"use strict";
/* ======================================================================
   PAML AI Assistant — prepare inputs, run codeml (WebAssembly) in workers,
   view results (embedded viewers) and summarise many genes.
   ====================================================================== */
window.PAML_STUDIO = true;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s||"").trim().replace(/\s+/g,"_").toLowerCase();
const pretty = s => String(s).replace(/_/g," ");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const fileStem = n => String(n||"").replace(/^.*[\\/]/,"").replace(/\.[^.]+$/,"");
const safeName = s => (String(s||"").trim().replace(/[^\p{L}\p{N}_.\-]+/gu,"_").replace(/^_+|_+$/g,"").slice(0,60)) || "gene";
function toast(msg, ms=2600){ const t=document.createElement("div"); t.className="toast"; t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(), ms); }
function fmtDur(ms){ if(ms==null) return "–"; const s=Math.round(ms/1000); if(s<60) return s+" s"; const m=Math.floor(s/60); if(m<60) return `${m} min ${s%60} s`; return `${Math.floor(m/60)} h ${m%60} min`; }
function fmtDate(t){ try{ return new Date(t).toLocaleString("en-US",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}); }catch(_){ return ""; } }
function saveFile(name, data, type="text/plain;charset=utf-8"){
  const blob = data instanceof Blob ? data : new Blob([data],{type});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
async function copyText(text, btn){
  const old=btn?.textContent;
  try{ await navigator.clipboard.writeText(text); if(btn) btn.textContent="Copied"; }
  catch(_){ const ta=document.createElement("textarea"); ta.value=text; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select(); let ok=false; try{ ok=document.execCommand("copy"); }catch(__){} ta.remove(); if(btn) btn.textContent= ok?"Copied":"Copy failed"; }
  if(btn) setTimeout(()=>btn.textContent=old,1400);
}

/* ---------------- statistics ---------------- */
function lgamma(z){ const c=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];
  if(z<0.5) return Math.log(Math.PI/Math.sin(Math.PI*z))-lgamma(1-z); z-=1; let x=c[0]; for(let i=1;i<9;i++) x+=c[i]/(z+i); const t=z+7.5; return 0.5*Math.log(2*Math.PI)+(z+0.5)*Math.log(t)-t+Math.log(x); }
function gammaQ(a,x){ if(x<=0) return 1; const lf=-x+a*Math.log(x)-lgamma(a);
  if(x<a+1){ let ap=a, sum=1/a, del=sum; for(let n=0;n<1000;n++){ ap++; del*=x/ap; sum+=del; if(Math.abs(del)<Math.abs(sum)*1e-15) break; } return Math.max(0,1-sum*Math.exp(lf)); }
  let b=x+1-a, c=1e300, d=1/b, h=d; for(let i=1;i<1000;i++){ const an=-i*(i-a); b+=2; d=an*d+b; if(Math.abs(d)<1e-300) d=1e-300; c=b+an/c; if(Math.abs(c)<1e-300) c=1e-300; d=1/d; const del=d*c; h*=del; if(Math.abs(del-1)<1e-15) break; }
  return Math.exp(lf)*h; }
const chi2sf = (x,k) => gammaQ(k/2, x/2);
const fmtP = p => p==null||isNaN(p) ? "–" : (p<1e-4 ? p.toExponential(2) : p<0.001 ? p.toFixed(5) : p.toFixed(4));
const fmtW = w => w==null||isNaN(w) ? "–" : w===0 ? "0" : w>=100 ? w.toFixed(1) : w>=10 ? w.toFixed(2) : w>=1 ? w.toFixed(3) : w>=0.001 ? w.toFixed(4) : w.toExponential(1);
function bh(ps){ const idx=ps.map((p,i)=>[p,i]).filter(x=>x[0]!=null&&!isNaN(x[0])).sort((a,b)=>a[0]-b[0]); const m=idx.length; const q=new Array(ps.length).fill(null); let run=1;
  for(let k=m-1;k>=0;k--){ run=Math.min(run, idx[k][0]*m/(k+1)); q[idx[k][1]]=run; } return q; }

/* ---------------- sequences & trees ---------------- */
function parseAlignment(text){
  { const conv = otherToFasta(text); if(conv) text = conv; }      // MEGA / NEXUS → FASTA
  const t = String(text||"").replace(/\r/g,"").replace(/^\uFEFF/,"").trim();
  if(!t) return null;
  let names=[], seqs=[];
  if(t.startsWith(">")){
    t.split(/\n(?=>)/).forEach(b=>{ const ls=b.split("\n"); names.push(ls[0].slice(1).trim().split(/\s+/)[0]); seqs.push(ls.slice(1).join("").replace(/\s/g,"")); });
  } else if(/^(CLUSTAL|MUSCLE|PROBCONS|KALIGN)/i.test(t)){
    const idx=new Map();
    t.split("\n").slice(1).forEach(l=>{ if(!l.trim()||/^\s/.test(l)) return; const m=l.match(/^(\S+)\s+([A-Za-z\-\.\*~?]+)/); if(!m) return;
      if(!idx.has(m[1])){ idx.set(m[1],names.length); names.push(m[1]); seqs.push(""); } seqs[idx.get(m[1])]+=m[2]; });
  } else {
    const m = t.match(/^\s*(\d+)\s+(\d+)/); if(!m) throw new Error("Only FASTA, PHYLIP, Clustal, MEGA and NEXUS alignments can be read");
    const n=+m[1], L=+m[2];
    const lines = t.split("\n").slice(1);
    const clean = x => x.replace(/[\s0-9]/g,"");   // PHYLIP blocks may carry position numbers at line ends
    const split = l => { let mm = l.match(/^(.*?\S)(?:\s{2,}|\t)(.*)$/); if(!mm) mm = l.match(/^(\S+)\s+(.*)$/); return mm ? [mm[1].trim(), clean(mm[2])] : [l.trim(), ""]; };
    // sequential: PAML's layout puts each name on its own line (names may contain single spaces, e.g. "I. Cfor"),
    // other files use "name  sequence"; take the reading under which every sequence has exactly L characters
    const ownLine = l => { const mm = l.match(/^(.*?\S)(?:\s{2,}|\t)(.*)$/); return mm ? [mm[1].trim(), clean(mm[2])] : [l.trim(), ""]; };
    const readSeq = sp => { const nn=[], ss=[]; let k=0;
      while(nn.length<n && k<lines.length){
        if(!lines[k].trim()){ k++; continue; }
        const [nm, sq] = sp(lines[k]); k++;
        let seq=sq;
        while(seq.length<L && k<lines.length){ if(lines[k].trim()) seq+=clean(lines[k]); k++; }
        nn.push(nm); ss.push(seq);
      }
      return (nn.length===n && ss.every(x=>x.length===L)) ? {nn, ss} : null; };
    const rs = readSeq(ownLine) || readSeq(split);
    const ok = !!rs; const nn = rs ? rs.nn : [], ss = rs ? rs.ss : [];
    if(ok){ names=nn; seqs=ss; }
    else {
      const nz = lines.filter(l=>l.trim()); const nn2=[], ss2=[];
      nz.slice(0,n).forEach(l=>{ const [a,b]=split(l); nn2.push(a); ss2.push(b); });
      nz.slice(n).forEach((l,j)=>{ ss2[j%n]+=clean(l); });
      names=nn2; seqs=ss2;
    }
  }
  if(!names.length) throw new Error("No sequences found");
  seqs = seqs.map(x=>x.toUpperCase());
  const len = Math.max(...seqs.map(x=>x.length));
  return {names, seqs, len, ragged: seqs.some(x=>x.length!==len)};
}
function looksNucleotide(aln){ let nt=0, tot=0; aln.seqs.forEach(s=>{ for(const c of s){ if("-?.~".includes(c)) continue; tot++; if("ACGTUN".includes(c)) nt++; } }); return tot && nt/tot > 0.9; }
const CODE = (()=>{ const b="TCAG", aa="FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG"; const m={}; let k=0; for(const x of b) for(const y of b) for(const z of b) m[x+y+z]=aa[k++]; return m; })();
/* PAML genetic codes, icode 0–11, copied from GeneticCode[][64] in PAML 4.10.9 tools.c
   (codon order TCAG × TCAG × TCAG, "*" = stop) */
const PAML_CODES = ["FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSS**VVVVAAAADDEEGGGG", "FFLLSSSSYY**CCWWTTTTPPPPHHQQRRRRIIMMTTTTNNKKSSRRVVVVAAAADDEEGGGG", "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSSSVVVVAAAADDEEGGGG", "FFLLSSSSYYQQCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNNKSSSSVVVVAAAADDEEGGGG", "FFLLSSSSYY**CCCWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", "FFLLSSSSYY**CC*WLLLSPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSGGVVVVAAAADDEEGGGG", "FFLLSSSSYY*QCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", "RRRRNNNNDDDDCCCCQQQQEEEEGGGGHHHHIIIILLLLKKKKMMMMFFFFPPPPSSSSTTTT"];
const CODE_LABELS = ["0:universal", "1:vertebrate mt.", "2:yeast mt.", "3:mold mt.", "4:invertebrate mt.", "5:ciliate nuclear", "6:echinoderm mt.", "7:euplotid mt.", "8:alternative yeast nu.", "9:ascidian mt.", "10:blepharisma nu.", "11:Ziheng's regular code"];
const codeTable = icode => { const t=PAML_CODES[icode]||PAML_CODES[0]; const m={}; let k=0; for(const x of "TCAG") for(const y of "TCAG") for(const z of "TCAG") m[x+y+z]=t[k++]; return m; };
const IUPAC = {A:"A",C:"C",G:"G",T:"T",R:"AG",Y:"CT",S:"CG",W:"AT",K:"GT",M:"AC",B:"CGT",D:"AGT",H:"ACT",V:"ACG",N:"ACGT"};
function tr1(c, T){ if(T[c]) return T[c];
  if(/^[ACGTRYSWKMBDHVN]{3}$/.test(c)){ const aas=new Set(); for(const x of IUPAC[c[0]]) for(const y of IUPAC[c[1]]) for(const z of IUPAC[c[2]]) aas.add(T[x+y+z]); if(aas.size===1) return [...aas][0]; }
  return "X"; }
function translateCodons(s, icode=0){ const T=codeTable(icode); s=s.toUpperCase().replace(/U/g,"T"); let o=""; for(let i=0;i+2<s.length;i+=3){ const c=s.slice(i,i+3); o += /^-+$/.test(c) ? "-" : /-/.test(c) ? "X" : tr1(c,T); } return o; }
function isStop(c, icode){ return codeTable(icode)[c]==="*"; }

/* ---------------- pal2nal: protein alignment + CDS → codon alignment ----------------
   Follows pal2nal.pl (Suyama, Torrents & Bork 2006): each aligned residue takes the next codon of
   the CDS, gaps become '---'. The coding region is located by translating the CDS (UTRs and a
   terminal stop are skipped). Optional filters work on whole columns, like -nogap / -nomismatch. */
function pal2nal(protAln, cds, {icode=0, nogap=true, nomismatch=true, nostop=true}={}){
  const T=codeTable(icode); const out={rows:[], report:[], errors:[], warns:[]};
  const L=protAln.len; const N=protAln.names.length;
  // pair protein and CDS records: exact name, then first word / case-insensitive, then order
  const key1=n=>String(n).trim(), key2=n=>String(n).trim().split(/[\s|]/)[0].toLowerCase();
  const byName=new Map(cds.names.map((n,i)=>[key1(n),i])), byKey=new Map(cds.names.map((n,i)=>[key2(n),i]));
  let pairs=protAln.names.map(n=> byName.has(key1(n)) ? byName.get(key1(n)) : byKey.has(key2(n)) ? byKey.get(key2(n)) : -1);
  if(pairs.every(x=>x<0) && cds.names.length===N){ pairs=protAln.names.map((_,i)=>i); out.warns.push("No names matched, so sequences were paired by their order in the files. Check that the order is the same."); }
  const gapCol=new Array(L).fill(false), misCol=new Array(L).fill(false), stopCol=new Array(L).fill(false);
  protAln.names.forEach((name,i)=>{
    const aln=(protAln.seqs[i]||"").padEnd(L,"-").toUpperCase();
    const rep={name, cds:null, start:null, mism:0, status:"ok", msg:""}; out.report.push(rep);
    if(pairs[i]<0){ rep.status="err"; rep.msg="No CDS with this name"; out.errors.push(`${name}: no CDS with the same name.`); out.rows.push(null); return; }
    rep.cds=cds.names[pairs[i]];
    const dna=cds.seqs[pairs[i]].toUpperCase().replace(/U/g,"T").replace(/[^ACGTRYSWKMBDHVN]/g,"");
    const pep=aln.replace(/[-.~]/g,""); const core=pep.replace(/\*+$/,"");
    // locate the coding region: exact match (X = any) in one of three frames, else best-scoring window
    let best=null;
    const re=new RegExp(core.replace(/[^A-Z*]/g,".").replace(/\*/g,"\\*").replace(/X/g,"."));
    for(let f=0;f<3 && !best;f++){ const tr=translateCodons(dna.slice(f), icode); const m=tr.match(re); if(m) best={off:f+3*m.index, score:core.length}; }
    if(!best){ for(let f=0;f<3;f++){ const tr=translateCodons(dna.slice(f), icode); const last=Math.max(0,tr.length-core.length);
        for(let j=0;j<=last;j++){ let sc=0; const n=Math.min(core.length, tr.length-j); for(let k=0;k<n;k++) if(core[k]===tr[j+k]||core[k]==="X") sc++; if(!best||sc>best.score) best={off:f+3*j, score:sc}; } } }
    if(!best || best.score < core.length*0.5){ rep.status="err"; rep.msg="Protein and CDS translation do not match"; out.errors.push(`${name}: the protein does not match the translated CDS (identity ${best?Math.round(100*best.score/Math.max(1,core.length)):0}%). Check that it is the same gene and that the genetic code is right.`); out.rows.push(null); return; }
    rep.start=best.off+1;
    let ptr=best.off, row="", short=false;
    for(let c=0;c<L;c++){ const aa=aln[c];
      if(aa==="-"||aa==="."||aa==="~"){ row+="---"; gapCol[c]=true; continue; }
      let cod=dna.slice(ptr,ptr+3); ptr+=3;
      if(cod.length<3){ short=true; cod=cod.padEnd(3,"N"); }
      const t=tr1(cod,T);
      if(aa==="*" || t==="*") stopCol[c]=true;
      if(aa!=="X" && aa!=="*" && t!==aa){ misCol[c]=true; rep.mism++; }
      row+=cod; }
    if(short){ rep.status="warn"; rep.msg="CDS shorter than the protein; padded with N"; out.warns.push(`${name}: the CDS is shorter than the protein; the missing codons were filled with N.`); }
    else if(rep.mism){ rep.status="warn"; rep.msg=`Codons with a different translation: ${rep.mism}`; }
    const after=dna.length-ptr; rep.trail = after; rep.lead = best.off;
    out.rows.push(row);
  });
  const keep=[]; let rmGap=0, rmMis=0, rmStop=0;
  for(let c=0;c<L;c++){ const g=nogap&&gapCol[c], m=nomismatch&&misCol[c], st=nostop&&stopCol[c];
    if(g) rmGap++; else if(m) rmMis++; else if(st) rmStop++;
    if(!(g||m||st)) keep.push(c); }
  out.cols={total:L, kept:keep.length, gap:gapCol.filter(Boolean).length, mis:misCol.filter(Boolean).length, stop:stopCol.filter(Boolean).length, rmGap, rmMis, rmStop};
  out.kept=keep;
  if(!out.errors.length){
    out.names=protAln.names.slice();
    out.seqs=out.rows.map(r=>keep.map(c=>r.slice(3*c,3*c+3)).join(""));
    out.fasta=out.names.map((n,i)=>`>${n}\n${(out.seqs[i].match(/.{1,60}/g)||[""]).join("\n")}`).join("\n")+"\n";
    const nn=out.names.length, len=keep.length*3;
    out.phylip=`  ${nn}  ${len}\n\n`+out.names.map((n,i)=>`${n}\n${(out.seqs[i].match(/.{1,60}/g)||[""]).join("\n")}\n`).join("\n");
  }
  return out;
}

function parseNewick(str){
  const s = String(str).trim(); let i=0;
  const ws=()=>{ while(i<s.length && /\s/.test(s[i])) i++; if(s[i]==="["){ while(i<s.length && s[i]!=="]") i++; i++; ws(); } };
  const readLabel=()=>{ ws(); let o="";
    if(s[i]==="'"||s[i]==='"'){ const q=s[i++]; while(i<s.length && s[i]!==q) o+=s[i++]; i++; return o; }
    while(i<s.length && !/[,():;\s#$\[]/.test(s[i])) o+=s[i++]; return o; };
  const tail=(n)=>{ for(let g=0; g<20; g++){ ws(); const c=s[i];
      if(c==="#"||c==="$"){ i++; let d=""; while(/[0-9.]/.test(s[i]||"")) d+=s[i++]; n.mark=c+(d||"1"); continue; }
      if(c===":"){ i++; ws(); let d=""; while(/[-0-9.eE+]/.test(s[i]||"")) d+=s[i++]; n.len=parseFloat(d); continue; }
      if(c && !/[,();]/.test(c)){ const l=readLabel(); if(!l){ i++; continue; } if(n.children.length) n.support=l; else if(!n.name) n.name=l; continue; }
      break; } };
  const node=()=>{ ws(); const n={children:[],name:"",len:null,mark:null};
    if(s[i]==="("){ i++; for(;;){ n.children.push(node()); ws(); if(s[i]===","){ i++; continue; } if(s[i]===")"){ i++; break; } throw new Error("Unbalanced parentheses in the tree"); } }
    else n.name=readLabel();
    tail(n); return n; };
  const root=node(); ws(); if(s[i]===";") i++;
  setParents(root); return root;
}
const tipsOf = n => n.children.length ? n.children.flatMap(tipsOf) : [n];
const walk = (n,f,p=null) => { f(n,p); n.children.forEach(c=>walk(c,f,n)); };
function setParents(root){ walk(root,(n,p)=>{ n.parent=p; }); walk(root,n=>{ n.key = tipsOf(n).map(t=>t.name).sort().join("|"); }); return root; }
function toNewick(root, {lengths=true, marks=true, markOk=null}={}){
  const w = n => { let s = n.children.length ? "("+n.children.map(w).join(",")+")" : n.name;
    if(marks && n.mark && n.parent && (!markOk || markOk(n.mark))) s += " "+n.mark;
    if(lengths && n.len!=null && n.parent && !isNaN(n.len)) s += ":"+(+n.len.toPrecision(8));
    return s; };
  return w(root)+";";
}
/* branch labels: "#2" / "$2" → 2; unmarked or #0 → 0 */
const labNum = m => { const x=String(m||"").match(/^[#$](\d+)$/); return x ? +x[1] : 0; };
/* label of every branch: its own mark, or the $k clade mark of an ancestor (branch-wise, like codeml) */
// A $k mark already labels the branch and every branch below it, so a #k or $k mark on a branch inside that clade
// adds nothing. Such marks are removed (they would only clutter the tree file); a different label inside the clade is kept.
function pruneRedundantMarks(T){
  setParents(T); branchLabels(T); let k=0;
  walk(T,(n,p)=>{ if(p && n.mark && n.inh>0 && labNum(n.mark)===n.inh){ n.mark=null; k++; } });
  if(k) branchLabels(T); return k;
}
function branchLabels(T){ walk(T,(n,p)=>{ const inh = !p ? 0 : (p.parent && /^\$\d+$/.test(p.mark||"")) ? labNum(p.mark) : (p.inh||0); n.inh=inh; n.lab = !p ? 0 : (n.mark ? labNum(n.mark) : inh); }); return T; }
function hasLengths(root){ let h=false; walk(root,(n,p)=>{ if(p && n.len!=null && !isNaN(n.len)) h=true; }); return h; }
/* unroot a bifurcating root: merge the two root branches into one */
function unroot(root){
  if(root.children.length!==2) return {changed:false};
  let [a,b]=root.children; let c = b.children.length ? b : (a.children.length ? a : null);
  if(!c) return {changed:false, warn:"A tree with only two sequences cannot be unrooted."};
  const o = c===b ? a : b; let warn=null;
  if(c.mark || o.mark){ if(c.mark && !o.mark) warn=`The branch just below the root (${c.mark}) was merged with the other root branch when unrooting. Check the root position if this branch is meant to be the foreground.`; o.mark = o.mark || c.mark; }
  if(o.len!=null || c.len!=null) o.len = (o.len||0)+(c.len||0);
  root.children = [...c.children, o];
  setParents(root);
  return {changed:true, warn};
}

/* ---------------- mlc parsing (for run summaries & the multi-gene table) ---------------- */
const MODEL_TITLE = {0:"one-ratio",1:"NearlyNeutral (2 categories)",2:"PositiveSelection (3 categories)",3:"discrete (3 categories)",7:"beta (10 categories)",8:"beta&w>1 (11 categories)"};
const MLAB = {"0":"M0","1":"M1a","2":"M2a","3":"M3","7":"M7","8":"M8","8a":"M8a"};
function lnLof(t){ const m=String(t||"").match(/lnL\(ntime:\s*(\d+)\s+np:\s*(\d+)\):\s*(-?[\d.]+)/); return m ? {ntime:+m[1], np:+m[2], lnL:+m[3]} : null; }
function bsClasses(t){
  const lines=String(t).split("\n"); const ci=lines.findIndex(l=>/MLEs of dN\/dS \(w\) for site classes/.test(l)); if(ci<0) return null;
  const grab=re=>{ for(let i=ci;i<Math.min(lines.length,ci+12);i++) if(re.test(lines[i])) return lines[i].replace(re,"").trim().split(/\s+/).map(Number); return null; };
  const prop=grab(/^\s*proportion/), bg=grab(/^\s*background w/), fg=grab(/^\s*foreground w/);
  return prop&&bg&&fg ? {prop,bg,fg} : null;
}
function parseSites(lines, startRe){
  const i0=lines.findIndex(l=>startRe.test(l)); if(i0<0) return [];
  const out=[];
  for(let k=i0+1;k<lines.length;k++){ const L=lines[k];
    const mm=L.match(/^\s*(\d+)\s+(\S)\s+([\d.]+)(\**)/);
    if(mm){ out.push({site:+mm[1], aa:mm[2], pp:+mm[3], star:mm[4]}); continue; }
    if(/Bayes Empirical Bayes \(BEB\)|The grid|Time used|^\s*(?:NSsites\s+)?Model\s+\d+:/.test(L)) break;
    if(out.length && L.trim()) break; }
  return out;
}
function seqfileOf(t){ const m=String(t).match(/^(?:CODONML|BASEML)[^\n]*?\)\s+(\S+)/m); return m ? fileStem(m[1]) : ""; }
function mlcHeader(t){ const r={}; let m; t=String(t);
  if((m=t.match(/ns\s*=\s*(\d+)\s+ls\s*=\s*(\d+)/))){ r.ns=+m[1]; r.ls=+m[2]; }
  if((m=t.match(/TREE\s*#\s*\d+:\s*([^;]*;)/))) r.numTree=m[1].replace(/\s+/g,"");
  r.seqNames=[]; [...t.matchAll(/^#(\d+):\s*(\S+)/gm)].forEach(x=>{ r.seqNames[+x[1]-1]=x[2]; });
  r.seqfile=seqfileOf(t); return r; }
/* split a (possibly multi-model) site-model mlc into blocks */
function siteBlocks(text){
  const t=String(text).replace(/\r/g,""); const heads=[...t.matchAll(/^[ \t]*(?:NSsites[ \t]+)?Model[ \t]+(\d+):[ \t]*([^\n]*)$/gm)];
  const parts = heads.length ? heads.map((h,i)=>({num:+h[1], text:t.slice(h.index, i+1<heads.length?heads[i+1].index:t.length)})) : [{num:null, text:t}];
  return parts.map(p=>{ const b={...lnLof(p.text), num:p.num}; const pt=p.text; let m;
    if((m=pt.match(/omega \(dN\/dS\)\s*=\s*([\d.]+)/))) b.omega=+m[1];
    if((m=pt.match(/Parameters in M8 \(beta&w>1\):\s*\n\s*p0\s*=\s*([\d.]+)\s+p\s*=\s*([\d.]+)\s+q\s*=\s*([\d.]+)\s*\n\s*\(p1\s*=\s*([\d.]+)\)\s*w\s*=\s*([\d.]+)/))) b.m8={p0:+m[1],p:+m[2],q:+m[3],p1:+m[4],w:+m[5]};
    const lines=pt.split("\n"); const ci=lines.findIndex(l=>/MLEs of dN\/dS \(w\) for site classes/.test(l));
    if(ci>=0){ let P=null,W=null; for(let i=ci+1;i<Math.min(lines.length,ci+10);i++){ if(/^\s*p:/.test(lines[i])) P=lines[i].replace(/^\s*p:/,"").trim().split(/\s+/).map(Number); if(/^\s*w:/.test(lines[i])) W=lines[i].replace(/^\s*w:/,"").trim().split(/\s+/).map(Number); } if(P&&W) b.classes={p:P,w:W}; }
    if(b.num==null){ if(/Parameters in M8/.test(pt)) b.num=8; else if(/Parameters in M7/.test(pt)) b.num=7;
      else if(b.classes&&b.classes.p.length===2&&Math.abs(b.classes.w[1]-1)<1e-9) b.num=1; else if(b.classes&&b.classes.p.length===3&&Math.abs(b.classes.w[1]-1)<1e-9) b.num=2; else if(b.classes&&b.classes.p.length===3) b.num=3; else if(b.omega!=null) b.num=0; }
    b.key=String(b.num); b.w1 = b.num===8 && b.m8 && Math.abs(b.m8.w-1)<1e-9;
    b.beb=parseSites(lines,/Bayes Empirical Bayes \(BEB\)/);
    return b; }).filter(b=>b.lnL!=null);
}
function classifyMlc(text){
  const t=String(text||""); if(!/lnL\(ntime/.test(t)) return null;
  if(/^\s*branch type\s+1:/m.test(t)) return null;          // clade model output: not part of the summary tables
  const c=bsClasses(t);
  if(c && c.fg.length===4){ const isNull=Math.abs(c.fg[2]-1)<1e-6; const L=lnLof(t);
    return {kind: isNull?"bs_null":"bs_alt", ...L, classes:c, beb: parseSites(t.split("\n"),/Bayes Empirical Bayes \(BEB\)/), hdr:mlcHeader(t)}; }
  const blocks=siteBlocks(t);
  if(blocks.length) return {kind:"site", blocks, hdr:mlcHeader(t)};
  return null;
}
/* names of the tips under #1/$1-marked branches in an mlc's numbered tree */
function foregroundNames(hdr){
  if(!hdr?.numTree) return "";
  try{ const T=parseNewick(hdr.numTree); const out=[];
    walk(T,(n,p)=>{ if(p && n.mark && /^[#$]1$/.test(n.mark)){ const tips=tipsOf(n).map(t=>hdr.seqNames[+t.name-1]||t.name); out.push(tips.length===1 ? tips[0] : `${n.mark==="$1"?"clade":"branch"}(${tips.slice(0,2).join(", ")}${tips.length>2?` +${tips.length-2}`:""})`); } });
    return out.join("; "); }catch(_){ return ""; }
}
function siteLRTs(models){
  const pairs=[["1","2","M1a–M2a",false,2],["7","8","M7–M8",false,2],["8a","8","M8a–M8",true,1]];
  const out={};
  pairs.forEach(([a,b,name,mix,dfd])=>{ const A=models[a], B=models[b]; if(!A||!B) return;
    const df = (A.np!=null&&B.np!=null&&B.np>A.np) ? B.np-A.np : dfd; const raw=2*(B.lnL-A.lnL), stat=Math.max(0,raw);
    out[name]={stat, raw, df, p: mix ? 0.5*chi2sf(stat,1) : chi2sf(stat,df)}; });
  return out;
}

/* ---------------- tiny ZIP writer (store only) ---------------- */
const CRC_T = (()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c = c&1 ? 0xEDB88320^(c>>>1) : c>>>1; t[n]=c>>>0; } return t; })();
function crc32(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=CRC_T[(c^u8[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function makeZip(files){ // files: [{name, data(string|Uint8Array)}]
  const enc=new TextEncoder(); const chunks=[], central=[]; let off=0;
  const d=new Date(); const dt=((d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1))&0xFFFF, dd=(((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate())&0xFFFF;
  for(const f of files){
    const name=enc.encode(f.name), data= typeof f.data==="string" ? enc.encode(f.data) : f.data; const crc=crc32(data);
    const h=new DataView(new ArrayBuffer(30)); h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x0800,true); h.setUint16(8,0,true); h.setUint16(10,dt,true); h.setUint16(12,dd,true); h.setUint32(14,crc,true); h.setUint32(18,data.length,true); h.setUint32(22,data.length,true); h.setUint16(26,name.length,true); h.setUint16(28,0,true);
    chunks.push(new Uint8Array(h.buffer), name, data);
    const c=new DataView(new ArrayBuffer(46)); c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint16(8,0x0800,true); c.setUint16(10,0,true); c.setUint16(12,dt,true); c.setUint16(14,dd,true); c.setUint32(16,crc,true); c.setUint32(20,data.length,true); c.setUint32(24,data.length,true); c.setUint16(28,name.length,true); c.setUint32(38, f.name.endsWith(".sh") ? (0o100755<<16)>>>0 : 0, true); c.setUint32(42,off,true);
    central.push(new Uint8Array(c.buffer), name); off += 30+name.length+data.length;
  }
  const cdSize=central.reduce((s,x)=>s+x.length,0); const e=new DataView(new ArrayBuffer(22)); e.setUint32(0,0x06054b50,true); e.setUint16(8,files.length,true); e.setUint16(10,files.length,true); e.setUint32(12,cdSize,true); e.setUint32(16,off,true);
  return new Blob([...chunks, ...central, new Uint8Array(e.buffer)], {type:"application/zip"});
}

/* ---------------- persistence (IndexedDB) ---------------- */
const DB = {
  db:null, ok:false, mem:new Map(),
  async open(){ try{ this.db = await new Promise((res,rej)=>{ const r=indexedDB.open("paml-studio",1); r.onupgradeneeded=()=>r.result.createObjectStore("jobs",{keyPath:"id"}); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); this.ok=true; }catch(e){ this.ok=false; } },
  tx(mode){ return this.db.transaction("jobs",mode).objectStore("jobs"); },
  async all(){ if(!this.ok) return [...this.mem.values()]; return new Promise((res,rej)=>{ const r=this.tx("readonly").getAll(); r.onsuccess=()=>res(r.result||[]); r.onerror=()=>rej(r.error); }); },
  async put(job){ const clean=JSON.parse(JSON.stringify(job, (k,v)=> k.startsWith("_") ? undefined : v)); this.mem.set(job.id, clean); if(!this.ok) return; return new Promise((res)=>{ const r=this.tx("readwrite").put(clean); r.onsuccess=()=>res(); r.onerror=()=>res(); }); },
  async del(id){ this.mem.delete(id); if(!this.ok) return; return new Promise(res=>{ const r=this.tx("readwrite").delete(id); r.onsuccess=()=>res(); r.onerror=()=>res(); }); },
};

/* ---------------- desktop app: native PAML could not run ----------------
   The desktop app runs PAML as native programs. When the start-up check fails (usually an antivirus program such as
   AhnLab V3 or Microsoft Defender blocked or quarantined a program, or macOS Gatekeeper refused it), the page still
   works with the WebAssembly engine, but says so, why, and how to fix it, and can check again without restarting. */
async function nativeWarn(){
  let st; try{ st=await window.pamlDesktop.nativeStatus?.(); }catch(_){}
  if(!st || st.ok) return;
  let el=document.getElementById("nativeWarn");
  if(!el){ el=document.createElement("div"); el.id="nativeWarn"; el.className="native-warn"; el.setAttribute("role","alert"); document.querySelector("header.bar").after(el); }
  const win=st.platform==="win32", mac=st.platform==="darwin";
  el.innerHTML=`<div class="nw-in"><b>PAML is running with the slower WebAssembly engine, not as native programs.</b>
    <span>Reason: ${esc(st.why||"the native programs did not pass the start-up check")}. Results are the same, but runs take longer.</span>
    ${win?`<span>This is usually an antivirus program (for example AhnLab V3 or Microsoft Defender) that blocked or quarantined a PAML program. In the antivirus program, restore the file if it was quarantined and add this folder to its exceptions, then press <i>Check again</i>:</span>`
      : mac?`<span>macOS may have refused to start the programs. Open the app once with right-click → Open, or allow it in System Settings → Privacy &amp; Security, then press <i>Check again</i>. The programs are in:</span>`
      :`<span>The programs are in:</span>`}
    <code>${esc(st.bin||"")}</code>
    <span class="nw-btns"><button type="button" class="primary" id="nwRe">Check again</button><button type="button" id="nwX">Use WebAssembly for now</button></span></div>`;
  el.hidden=false;
  el.querySelector("#nwX").onclick=()=>{ el.hidden=true; };
  el.querySelector("#nwRe").onclick=async()=>{ const b=el.querySelector("#nwRe"); b.disabled=true; b.textContent="Checking…";
    let r; try{ r=await window.pamlDesktop.nativeRecheck(); }catch(_){}
    if(r && r.ok){ Engine.native=true; document.documentElement.classList.add("native"); el.hidden=true; setEngine("ok","PAML ready · native"); toast("Native PAML programs are used from now on."); }
    else{ b.disabled=false; b.textContent="Check again"; toast(`Still blocked: ${r&&r.why||"the native programs do not run"}.`); } };
}

/* ---------------- codeml engine ---------------- */
const Engine = {
  module:null, ready:null, error:null, native:false,
  init(){
    this.ready = (async()=>{
      // desktop app: native PAML executables when they are installed next to the app
      try{ if(window.pamlDesktop?.pamlAvailable && await window.pamlDesktop.pamlAvailable()){ this.native=true; this.module=true; document.documentElement.classList.add("native"); return true; } }catch(_){}
      const b64 = document.getElementById("codeml-wasm").textContent.trim();
      const bin = Uint8Array.from(atob(b64), c=>c.charCodeAt(0));
      let bytes;
      if(typeof DecompressionStream!=="undefined"){ bytes = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); }
      else throw new Error("This browser does not support DecompressionStream. Please use a current Chrome, Edge, Firefox or Safari.");
      this.bytes = bytes; this.module = await WebAssembly.compile(bytes);
      this.workerURL = URL.createObjectURL(new Blob([WORKER_SRC], {type:"text/javascript"}));
      return true;
    })().then(()=>{ setEngine("ok", this.native ? "PAML ready · native" : "PAML ready"); if(window.pamlDesktop && !this.native) nativeWarn(); }, e=>{ this.error=e; setEngine("err","Engine error: "+e.message); throw e; });
    return this.ready;
  },
  /* mcmctree + baseml modules, decoded on first use */
  dating:null,
  loadDating(){
    if(this.native) return Promise.resolve(true);
    if(this.dating) return this.dating;
    const dec = async id => { const b64=document.getElementById(id).textContent.trim(); const bin=Uint8Array.from(atob(b64), c=>c.charCodeAt(0));
      return WebAssembly.compile(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); };
    this.dating = (async()=>{ await this.ready; const [mc, bm] = await Promise.all([dec("mcmctree-wasm"), dec("baseml-wasm")]); this.mcmctree=mc; this.baseml=bm; return true; })();
    return this.dating;
  },
  /* run one codeml (or mcmctree) process; returns a controller {promise, cancel} */
  run({ctlName, files, onLog, prog="codeml"}){
    if(this.native) return this.runNative({ctlName, files, onLog, prog});
    let worker, settled=false, rejectFn;
    const promise = new Promise((resolve,reject)=>{
      rejectFn=reject;
      worker = new Worker(this.workerURL);
      worker.onmessage = e => { const m=e.data;
        if(m.type==="out") onLog && onLog(m.text);
        else if(m.type==="done"){ settled=true; worker.terminate(); resolve(m); } };
      worker.onerror = e => { if(settled) return; settled=true; worker.terminate(); reject(new Error(e.message||"worker error")); };
      if(prog==="mcmctree") worker.postMessage({module:this.mcmctree, helpers:{baseml:this.baseml, codeml:this.module}, args:["mcmctree", ctlName], files});
      else try{ worker.postMessage({module:this.module, args:["codeml", ctlName], files}); }
      catch(err){ worker.postMessage({bytes:this.bytes, args:["codeml", ctlName], files}); }
    });
    return {promise, cancel(){ if(settled) return; settled=true; worker.terminate(); rejectFn(Object.assign(new Error("Stopped"),{cancelled:true})); }};
  }
};
Engine.runNative = function({ctlName, files, onLog, prog}){
  const D=window.pamlDesktop, id=uid(); let settled=false, rejectFn;
  const off=D.onPamlOut(id, t=>{ if(!settled) onLog && onLog(t); });
  const promise=new Promise((resolve,reject)=>{ rejectFn=reject;
    D.pamlRun({id, prog, ctlName, files}).then(res=>{ off(); if(settled) return; settled=true; resolve({code:res.code, err:res.err||null, files:res.files||{}}); },
      e=>{ off(); if(settled) return; settled=true; reject(e); }); });
  return {promise, cancel(){ if(settled) return; settled=true; off(); D.pamlCancel(id); rejectFn(Object.assign(new Error("Stopped"),{cancelled:true})); }};
};
function setEngine(kind, text){ const el=$("engine"); el.className="engine "+kind; $("engineText").textContent=text; }

/* ---------------- ctl generation ---------------- */
function ctlText(o){
  const rows = [
    ["seqfile", o.seqfile, "alignment file"], ["treefile", o.treefile, "tree file"], ["outfile", o.outfile||"mlc", "main result file"],
    ["noisy", 3], ["verbose", o.verbose??1], ["runmode", 0, "user tree"],
    ["seqtype", 1, "codons"], ["CodonFreq", o.CodonFreq, "0:1/61 1:F1X4 2:F3X4 3:F61 4:F1x4MG 5:F3x4MG 6:FMutSel0 7:FMutSel"], ["estFreq", o.estFreq??0, "0: observed freqs, 1: estimate by ML"],
    ["ndata", 1], ["clock", 0], ["aaDist", 0],
    ["model", o.model, o.model===1 ? "free ratios: one ω per branch" : o.model===2 ? (String(o.NSsites)==="0" ? "branch model: one ω per branch type (#0, #1, …)" : "ω varies among branches (branch-site)") : o.model===3 ? "clade models: ω varies among branch types" : "one ω for all branches"], ["NSsites", o.NSsites, o.note||""],
    ["icode", o.icode], ["Mgene", 0],
    ["fix_kappa", o.fixKappa??0, (o.fixKappa?"kappa fixed":"kappa estimated")], ["kappa", o.kappa??2, (o.fixKappa?"fixed value":"initial value")],
    ["fix_omega", o.fix_omega, o.fix_omega ? "omega fixed (null hypothesis)" : "omega estimated"], ["omega", o.omega, o.fix_omega ? "fixed value" : "initial value"],
    ["fix_alpha", 1], ["alpha", 0], ["Malpha", 0], ...(o.ncatG ? [["ncatG", o.ncatG, o.NSsites==3 || o.NSsites==="3" ? `M3: ${o.ncatG} classes` : `beta: ${o.ncatG} classes${o.NSsites==8||o.NSsites==="8"?" (+1 ω class)":""}`]] : []),
    ["getSE", o.getSE??0], ["RateAncestor", o.rateAnc??0],
    ["Small_Diff", o.smallDiff], ["cleandata", o.cleandata], ["fix_blength", o.fixBL, "0: ignore, -1: random, 1: initial, 2: fixed, 3: proportional"], ["method", o.method??0, "0: simultaneous, 1: one branch at a time"],
  ];
  return `* ${o.title}\n* Written by PAML AI Assistant (${new Date().toLocaleString("en-US")})\n\n` + rows.map(([k,v,c])=>`${k.padStart(13)} = ${String(v).padEnd(12)}${c?` * ${c}`:""}`).join("\n") + "\n";
}

/* ======================================================================
   1. PREPARE
   ====================================================================== */
const P = { mode:"codon", text:{}, src:{}, aln:null, prot:null, tree:null, treeWarn:null, notes:[], markMode:"#1", markSym:"#", markNum:1, fileSel:null, plan:null, p2n:null };
const PSLOTS_BY = {
  codon:[
    {key:"codon", title:"Codon alignment", hint:"pal2nal output · FASTA, PHYLIP, Clustal, MEGA, NEXUS", req:true},
    {key:"tree",  title:"Tree", hint:"Newick · #1 marks allowed", req:true},
    {key:"prot",  title:"Protein alignment", hint:"optional · for site positions in the viewer", req:false} ],
  p2n:[
    {key:"prot",  title:"Protein alignment", hint:"FASTA, Clustal, PHYLIP, MEGA, NEXUS", req:true},
    {key:"cds",   title:"CDS sequences", hint:"unaligned · FASTA", req:true},
    {key:"tree",  title:"Tree", hint:"Newick · #1 marks allowed", req:true} ],
};
const MODE_HINT = {
  codon:"Add a codon alignment you already made (e.g. with pal2nal). With the protein alignment as well, the viewers show positively selected sites at their original alignment positions.",
  p2n:"Add a protein alignment and the unaligned CDS (same names) and this page builds the codon alignment, as pal2nal does. The protein alignment is also passed to the result viewers.",
};
function setMode(m){ P.mode=m; $("pMode").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed", x.dataset.v===m?"true":"false")); $("pModeHint").textContent=MODE_HINT[m]; $("p2nPanel").hidden = m!=="p2n"; renderPSlots(); }
function renderPSlots(){
  $("pSlots").innerHTML = PSLOTS_BY[P.mode].map(s=>{ const has=!!P.text[s.key], src=P.src[s.key]||"";
    return `<div class="slot"><div class="t">${esc(s.title)} <small>${esc(s.hint)}</small></div>
      ${has?`<div class="st ${src.startsWith("Example")?"ex":"ok"}" title="${esc(src)}">${esc(src)}</div>`:`<div class="st">${s.req?"Empty":"None (optional)"}</div>`}
      <div class="acts"><label class="btn" for="pf_${s.key}">File<input type="file" id="pf_${s.key}" data-k="${s.key}"></label>
      <button type="button" data-paste="${s.key}">Paste</button>${has?`<button type="button" data-del="${s.key}">Clear</button>`:""}</div>
      <div hidden id="ppw_${s.key}"><textarea id="pta_${s.key}" spellcheck="false" placeholder="Paste the content here"></textarea>
      <div style="display:flex;gap:6px;margin-top:4px"><button type="button" class="primary" data-apply="${s.key}">Apply</button><button type="button" data-paste="${s.key}">Close</button></div></div></div>`; }).join("");
}
function classifyInput(text){
  const t=String(text).trim(); if(!t) return null;
  if(/CODONML|lnL\(ntime/.test(t)) return "mlc";
  if(/^\s*(seqfile|treefile|outfile|noisy)\s*=/m.test(t)) return "ctl";
  if(/^#nexus/i.test(t) && /begin\s+trees\s*;/i.test(t) && !/\bmatrix\b/i.test(t)) return "tree";
  const firstNonHeader = t.replace(/^\s*\d+\s+\d+\s*\n/,"").trim();
  if(firstNonHeader.startsWith("(")) return "tree";
  try{ const a=parseAlignment(t); if(!looksNucleotide(a)) return "prot";
    const aligned = a.seqs.some(x=>/-/.test(x)) || (a.names.length>1 && !a.ragged);
    return aligned ? "codon" : "cds"; }catch(_){ return null; }
}
function pSet(k, text, src){ P.text[k]=text; P.src[k]=src; if(k==="tree") P.treeRaw=null; if((k==="codon" || (P.mode==="p2n" && (k==="prot"||k==="cds"))) && (!$("pGene").value.trim() || $("pGene").dataset.auto==="1")){ const g=fileStem(src).replace(/(\.muscleout|\.mafft|_mafft|_muscle|_prot|_protein|_aa|_pep)$/i,"").replace(/(_pal2nal|\.pal2nal|_codon|_cds|_aln|\.aln|_nt)$/i,"").replace(/(_domain|_prot|_protein)$/i,""); if(src!=="Example" && src!=="Pasted text"){ $("pGene").value=safeName(g); $("pGene").dataset.auto="1"; } } }
/* find the tree in Newick or NEXUS text (FigTree, MrBayes, BEAST); NEXUS translate tables are applied */
function treeLine(text){
  let t=String(text).replace(/\r/g,"");
  if(/#NEXUS/i.test(t) || /begin\s+trees\s*;/i.test(t)){
    const blk=(t.match(/begin\s+trees\s*;([\s\S]*?)end\s*;/i)||[])[1] || t;
    const tr={}; const tm=blk.match(/translate\s+([\s\S]*?);/i);
    if(tm) tm[1].split(",").forEach(x=>{ const m=x.trim().match(/^(\S+)\s+(.+)$/); if(m) tr[m[1]]=m[2].trim().replace(/^['"]|['"]$/g,""); });
    const tl=blk.match(/^\s*u?tree\s+[^=]+=\s*(?:\[[^\]]*\]\s*)*([^;]*;)/im); if(!tl) throw new Error("No tree line found in the NEXUS file");
    let nw=tl[1];
    if(Object.keys(tr).length) nw=nw.replace(/([(,]\s*)([^\s,():;\[]+)/g,(m,pre,id)=> pre+(tr[id]!=null ? tr[id].replace(/\s+/g,"_") : id));
    return nw;
  }
  const i=t.indexOf("("); if(i<0) throw new Error("No Newick tree found"); const j=t.indexOf(";",i); return t.slice(i, j>=0?j+1:undefined); }
function runP2N(notes){
  P.p2n=null; const rep=$("p2nReport");
  if(P.mode!=="p2n"){ return null; }
  let prot=null, cds=null;
  try{ if(P.text.prot){ prot=parseAlignment(P.text.prot); if(looksNucleotide(prot)){ notes.push(["err","The protein alignment slot contains nucleotide sequences."]); prot=null; } } }catch(e){ notes.push(["err","Protein alignment: "+e.message]); }
  try{ if(P.text.cds){ cds=parseAlignment(P.text.cds); if(!looksNucleotide(cds)){ notes.push(["err","The CDS slot contains protein sequences."]); cds=null; } } }catch(e){ notes.push(["err","CDS: "+e.message]); }
  $("p2nTranslate").disabled = !cds;
  P.p2nCds=cds;
  if(!prot || !cds){ rep.innerHTML=`<div class="empty">${!prot&&!cds?"Add a protein alignment and the CDS":!prot?"Add a protein alignment":"Add the CDS"} to build the codon alignment here.${cds&&!prot?" No protein alignment yet? Use “Save translated CDS” to get a protein FASTA and align it.":""}</div>`; $("p2nSaveFa").disabled=$("p2nSavePhy").disabled=true; $("p2nSub").textContent="Aligns the CDS codon by codon to the protein alignment"; return null; }
  if(prot.ragged) notes.push(["warn","Protein alignment rows differ in length. Short rows are padded with gaps."]);
  const r=pal2nal(prot, cds, {icode:+$("pIcode").value, nogap:$("p2nNogap").checked, nomismatch:$("p2nNomis").checked, nostop:$("p2nNostop").checked});
  P.p2n=r;
  r.errors.forEach(e=>notes.push(["err","pal2nal: "+e])); r.warns.forEach(w=>notes.push(["warn","pal2nal: "+w]));
  const extra=cds.names.filter(n=>!r.report.some(x=>x.cds===n)); if(extra.length) notes.push(["info",`${extra.length} CDS not in the protein alignment ${extra.length===1?"was":"were"} ignored: ${extra.slice(0,3).join(", ")}${extra.length>3?" …":""}`]);
  const c=r.cols;
  const removed=[c.rmGap?`${c.rmGap} gap`:"", c.rmMis?`${c.rmMis} mismatch`:"", c.rmStop?`${c.rmStop} stop`:""].filter(Boolean).join(", ");
  $("p2nSub").textContent = r.errors.length ? "Could not build the codon alignment (see errors)" : `${c.total} alignment columns → ${c.kept} codons${removed?` (removed: ${removed})`:""}`;
  rep.innerHTML = `<div class="scroll-x"><table><thead><tr><th>Protein</th><th style="text-align:left">CDS</th><th>Start</th><th>Mismatches</th><th style="text-align:left">Status</th></tr></thead><tbody>${r.report.map(x=>`<tr><td class="lab">${esc(x.name)}</td><td class="lab" style="text-align:left">${x.cds?esc(x.cds)+(x.cds!==x.name?' <span class="muted">(different name)</span>':""):"–"}</td><td>${x.start??"–"}</td><td>${x.cds?x.mism:"–"}</td><td class="lab" style="text-align:left"><span class="st ${x.status==="ok"?"done":x.status==="warn"?"queued":"error"}">${x.status==="ok"?"OK":x.status==="warn"?"Check":"Error"}</span> <span class="muted" style="font-size:12px">${esc(x.msg)}</span></td></tr>`).join("")}</tbody></table></div>
    <p class="hint" style="margin-top:6px">Columns with gaps: ${c.gap} · translation mismatches: ${c.mis} · stop-codon columns: ${c.stop}${!$("p2nNogap").checked&&c.gap?" · codeml treats gaps as ambiguous data (cleandata = 0)":""}${!$("p2nNomis").checked&&c.mis?" · with mismatched codons kept, BEB residues may differ from the protein alignment":""}</p>`;
  $("p2nSaveFa").disabled=$("p2nSavePhy").disabled=!r.fasta;
  return r.fasta || null;
}
function pBuild(){
  const notes=[]; P.aln=null; P.prot=null;
  const codonText = P.mode==="p2n" ? runP2N(notes) : P.text.codon;
  // codon alignment
  if(codonText){
    try{ const a=parseAlignment(codonText);
      if(!looksNucleotide(a)) notes.push(["err","The codon alignment slot contains protein sequences. Please add the pal2nal output (nucleotides)."]);
      else {
        const icode=+$("pIcode").value; const bad=[];
        a.names.forEach((n,i)=>{ if(/[\s(),:;#$]/.test(n)) bad.push(n); });
        if(a.ragged) notes.push(["err","Sequences differ in length. Check that the file is aligned."]);
        if(a.len%3) notes.push(["err",`Alignment length ${a.len} is not a multiple of 3.`]);
        const stops=[]; a.seqs.forEach((s,i)=>{ for(let c=0;c+2<s.length;c+=3){ const cd=s.slice(c,c+3); if(isStop(cd,icode)){ stops.push(`${a.names[i]} codon ${c/3+1} (${cd})`); } } });
        if(stops.length){ const last=stops.filter(x=>{ const m=x.match(/ codon (\d+) \(/); return +m[1]===a.len/3; }); const mid=stops.filter(x=>!last.includes(x));
          if(mid.length) notes.push(["err",`Internal stop codons: ${mid.slice(0,4).join(", ")}${mid.length>4?` and ${mid.length-4} more`:""}. codeml will not run.`]);
          if(last.length) notes.push(["warn",`Sequences ending in a stop codon: ${last.length}. The last codon is removed before running.`]); P.trimLastStop = last.length>0 && !mid.length; } else P.trimLastStop=false;
        const dup=a.names.filter((n,i)=>a.names.indexOf(n)!==i); if(dup.length) notes.push(["err",`Duplicate sequence names: ${[...new Set(dup)].join(", ")}`]);
        if(bad.length) notes.push(["err",`Sequence names contain spaces, parentheses, colons or similar: ${bad.slice(0,3).join(", ")}`]);
        const gapCols = (()=>{ let g=0; for(let c=0;c<a.len;c+=3) if(a.seqs.some(s=>/-/.test(s.slice(c,c+3)))) g++; return g; })();
        notes.push(["ok",`Codon alignment: ${a.names.length} sequences × ${Math.floor(a.len/3)} codons${gapCols?` (${gapCols} codon columns with gaps)`:""}`]);
        if(a.names.length>40) notes.push(["warn",`${a.names.length} sequences. Browser runs may take tens of minutes or more; consider downloading the ZIP and running on a server.`]);
        P.aln=a;
      }
    }catch(e){ notes.push(["err","Could not read the codon alignment: "+e.message]); }
  }
  if(P.text.prot && P.mode==="codon"){ try{ P.prot=parseAlignment(P.text.prot); if(looksNucleotide(P.prot)) notes.push(["warn","The protein alignment slot seems to contain nucleotides."]); }catch(e){ notes.push(["err","Protein alignment: "+e.message]); } }
  // tree
  if(P.text.tree && !P.treeRaw){
    const keep=new Map(); if(P.tree && P.keepMarks) walk(P.tree,(n,p)=>{ if(p && n.mark) keep.set(n.key, n.mark); });
    try{ P.tree=parseNewick(treeLine(P.text.tree)); P.treeRaw=true; P.treeWarn=null;
      tipsOf(P.tree).forEach(n=>{ if(/\s/.test(n.name)) n.name=n.name.trim().replace(/\s+/g,"_"); }); setParents(P.tree);
      P.treeHad={len:hasLengths(P.tree), sup:(()=>{ let k=false; walk(P.tree,n=>{ if(n.support) k=true; }); return k; })()};
      if(keep.size){ walk(P.tree,n=>{ n.mark=null; }); walk(P.tree,(n,p)=>{ if(p && keep.has(n.key)) n.mark=keep.get(n.key); }); }
      if($("pUnroot").checked){ const u=unroot(P.tree); if(u.changed) P.treeUnrooted=true; else P.treeUnrooted=false; P.treeWarn=u.warn||null; } else P.treeUnrooted=false;
      const red=pruneRedundantMarks(P.tree);
      if(red) notes.push(["info",`${red} mark${red>1?"s":""} inside a $ clade with the same number ${red>1?"were":"was"} removed: $1 on the branch leading to a clade already labels every branch below it.`]);
    }catch(e){ P.tree=null; notes.push(["err","Could not read the tree: "+e.message]); }
  }
  if(!P.text.tree) P.tree=null;
  if(P.tree && P.aln){ // PAML trees may use sequence numbers instead of names
    const tips=tipsOf(P.tree); const n=P.aln.names.length;
    if(tips.every(t=>/^\d+$/.test(t.name) && +t.name>=1 && +t.name<=n)){ tips.forEach(t=>{ t.name=P.aln.names[+t.name-1]; }); setParents(P.tree); notes.push(["info","Sequence numbers in the tree were replaced with alignment names (1 → first sequence)."]); }
  }
  if(P.tree){
    const tips=tipsOf(P.tree).map(t=>t.name);
    if(P.treeUnrooted) notes.push(["info","The rooted tree was unrooted (the two root branches were merged)."]);
    if(P.treeHad && (P.treeHad.len||P.treeHad.sup)){ const what=[P.treeHad.len?"branch lengths":"", P.treeHad.sup?"support values":""].filter(Boolean).join("·");
      if(+$("pFixBL").value>0 && P.treeHad.len) notes.push(["info",`fix_blength = ${$("pFixBL").value}, so branch lengths are kept for codeml${P.treeHad.sup?" (support values removed)":""}.`]);
      else if($("pStrip").checked) notes.push(["info",`The tree's ${what} were removed; codeml gets the topology only.`]); }
    if(P.treeWarn) notes.push(["warn",P.treeWarn]);
    if(P.tree.children.length===2 && !$("pUnroot").checked) notes.push(["warn","The tree is rooted. With clock = 0 an unrooted tree is recommended."]);
    if(P.aln){
      const A=new Set(P.aln.names), T=new Set(tips);
      const miss=tips.filter(n=>!A.has(n)), extra=P.aln.names.filter(n=>!T.has(n));
      if(miss.length) notes.push(["err",`In the tree but not in the alignment: ${miss.slice(0,5).join(", ")}${miss.length>5?` and ${miss.length-5} more`:""}`]);
      if(extra.length) notes.push(["err",`In the alignment but not in the tree: ${extra.slice(0,5).join(", ")}${extra.length>5?` and ${extra.length-5} more`:""}`]);
      if(!miss.length && !extra.length) notes.push(["ok",`All ${tips.length} names match between tree and alignment.`]);
    }
    const marks=[]; walk(P.tree,(n,p)=>{ if(p && n.mark) marks.push(n.mark); });
    const labs=[...new Set(marks.map(labNum).filter(x=>x>0))].sort((a,b)=>a-b);
    const clade=$("anaClade").checked, branch=$("anaBranch").checked;
    if(branch){
      if(!labs.length) notes.push(["warn","Branch models need at least one marked branch or clade (#1 or $1). Unmarked branches are the background (ω₀)."]);
      else if(labs.some((l,i)=>l!==i+1)) notes.push(["err",`Number the branch labels consecutively from 1 (found ${labs.map(l=>"#"+l).join(", ")}).`]);
      else { notes.push(["ok",`Branch models: ${labs.length+1} ω (ω₀ background${labs.map(l=>`, ω${l} for #${l}`).join("")}); two-ratio vs M0 has df = ${labs.length}.`]);
        if($("pBrFix1").checked && labs.length>1) notes.push(["info","The ω₁ = 1 test is run only when #1 is the only label, so it is skipped here."]); }
    }
    if($("anaBS").checked){
      if(!labs.includes(1)) notes.push(["warn","Branch-site analysis needs a foreground mark (#1). Click a branch in the tree on the right."]);
      if(labs.some(l=>l>1)){ if(clade || branch) notes.push(["info",`Branch-site Model A uses only the #1 marks; ${labs.filter(l=>l>1).map(l=>"#"+l).join(", ")} ${labs.filter(l=>l>1).length>1?"are":"is"} used by the ${clade&&branch?"branch and clade":clade?"clade":"branch"} models only.`]);
        else notes.push(["err",`Branch-site Model A uses only two branch types: foreground (#1) and background. Mark only the foreground with #1; unmarked branches are background (#0). Remove the ${[...new Set(marks.filter(m=>labNum(m)>1))].join(", ")} marks, change them to #1, or also pick Branch models or Clade models.`]); }
    }
    if(clade){
      if(!labs.length) notes.push(["warn","Clade models need at least one marked clade: choose Clade $ above the tree and click the branch leading to the clade ($1). Unmarked branches form branch type 0."]);
      else if(labs.some((l,i)=>l!==i+1)) notes.push(["err",`Number the branch labels consecutively from 1 (found ${labs.map(l=>"#"+l).join(", ")}).`]);
      else notes.push(["ok",`${labs.length+1} branch types for the clade models: type 0 (unmarked)${labs.map(l=>`, type ${l} (${[...new Set(marks.filter(m=>labNum(m)===l))].join(" / ")})`).join("")}. The LRT has df = ${labs.length}.`]);
    }
    const fbl=+$("pFixBL").value;
    if(fbl>0 && !hasLengths(P.tree)) notes.push(["err",`fix_blength = ${fbl} requires branch lengths in the tree.`]);
    if(fbl===2 && hasLengths(P.tree)){ let z=0; walk(P.tree,(n,p)=>{ if(p && !n.children.length && !(n.len>0)) z++; }); if(z) notes.push(["warn",`${z} terminal branches have length 0. Fixing different sequences at zero distance can make codeml abort (manual).`]); }
  }
  if(!$("anaBranch").checked && !$("anaBS").checked && !$("anaSite").checked && !$("anaClade").checked) notes.push(["warn","Pick at least one analysis."]);
  const sd=+$("pSmall").value; if(!(sd>0)) notes.push(["err","Small_Diff must be positive (e.g. 1e-7)."]); else if(sd<1e-8 || sd>1e-5) notes.push(["warn","Small_Diff between 1e-8 and 1e-5 is recommended (manual)."]);
  if(!(+$("pKappa").value>0)) notes.push(["err","kappa must be positive."]);
  if(!(+$("pSiteW").value>0)) notes.push(["err","The site-model starting ω must be positive."]);
  if(+$("pEstFreq").value===1 && +$("pCF").value<4) notes.push(["info","estFreq = 1 matters only for CodonFreq 4–7."]);
  if($("anaSite").checked && !$("pSplit").checked && (+$("pNcat3").value!==3 || +$("pNcatB").value!==10)) notes.push(["info","In a single batch run codeml uses its default ncatG (M3 = 3, beta = 10), so the ncatG advanced settings do not apply."]);
  P.notes=notes;
  $("siteOpts").hidden = !$("anaSite").checked; $("cladeOpts").hidden = !$("anaClade").checked; $("branchOpts").hidden = !$("anaBranch").checked;
  $("pNotes").innerHTML = notes.map(([k,t])=>`<div class="note ${k}"><span class="dot"></span><span>${esc(t)}</span></div>`).join("");
  renderPTree(); buildPlan(); renderPlan();
}
/* lengths are written only when asked for, or when fix_blength needs them */
function keepLengths(){ if(!P.tree || !hasLengths(P.tree)) return false; return +$("pFixBL").value>0 || !$("pStrip").checked; }   // 1, 2, 3 use the tree's lengths
function renderPTree(){
  const el=$("pTree");
  if(!P.tree){ el.innerHTML=`<div class="empty">The tree is drawn here once added.</div>`; $("pNewick").textContent=""; return; }
  const T=P.tree, tips=tipsOf(T); const hasLen=hasLengths(T);
  walk(T,(n,p)=>{ n.dx = p ? p.dx + (hasLen ? Math.max(0,n.len||0) : 1) : 0; });
  if(!hasLen){ const md=Math.max(...tips.map(t=>t.dx)); tips.forEach(t=>t.dx=md); }
  let k=0; const setY=n=>{ if(!n.children.length){ n.yy=k++; return; } n.children.forEach(setY); n.yy=(n.children[0].yy+n.children[n.children.length-1].yy)/2; }; setY(T);
  // branch types: own #k / $k mark, or inherited from a $k clade mark
  branchLabels(T); const clade=$("anaClade").checked || $("anaBranch").checked;
  const lc = k => k===1 ? " fg" : k>1 ? " l"+Math.min(k,5) : "";
  const maxD=Math.max(...tips.map(t=>t.dx))||1;
  const labW=Math.min(260, Math.max(...tips.map(t=>pretty(t.name).length))*7.2+16);
  const W=Math.max(300, el.clientWidth||520), padL=12, padT=12, rowH=Math.max(18, Math.min(26, 460/tips.length)), H=padT+tips.length*rowH+(hasLen?34:14);
  const sx=d=>padL+d/maxD*(W-padL-labW-10), sy=y=>padT+y*rowH+rowH/2;
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tree for marking the foreground">`;
  walk(T,(n,p)=>{
    if(n.children.length){ const l0=n.children[0].lab; const same = l0>0 && n.children.every(c=>c.lab===l0 && c.inh===l0); s+=`<line class="br${same?lc(l0):""}" x1="${sx(n.dx)}" x2="${sx(n.dx)}" y1="${sy(n.children[0].yy)}" y2="${sy(n.children[n.children.length-1].yy)}"/>`; }
    if(p){ const x0=sx(p.dx), x1=Math.max(sx(n.dx), x0+2), y=sy(n.yy);
      s+=`<line class="hit" data-key="${esc(n.key)}" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"><title>${esc(tipsOf(n).length>1?`clade (${tipsOf(n).length} sequences)`:n.name)}${n.len!=null?` · length ${n.len}`:""}</title></line>`;
      s+=`<line class="br${lc(n.lab)}" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" pointer-events="none"/>`;
      if(n.mark){ const k=labNum(n.mark); s+=`<text class="mk${k>1?(clade?lc(k):" warnmk"):""}" x="${(x0+x1)/2}" y="${y-5}" text-anchor="middle">${esc(n.mark)}</text>`; } }
    if(!n.children.length) s+=`<text class="tip${lc(n.lab)}" x="${sx(n.dx)+6}" y="${sy(n.yy)+4}">${esc(pretty(n.name))}</text>`;
  });
  if(hasLen){ const target=maxD/4, mag=Math.pow(10,Math.floor(Math.log10(target))); const val=[1,2,5].map(f=>f*mag).reduce((b,v)=>Math.abs(v-target)<Math.abs(b-target)?v:b, mag);
    const y=H-12, x0=padL, x1=sx(val); s+=`<g class="axis"><line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" style="stroke:var(--muted)"/><text x="${x1+6}" y="${y+4}">${+val.toPrecision(3)}</text></g>`; }
  el.innerHTML=s+`</svg>`;
  el.querySelectorAll(".hit").forEach(h=>h.addEventListener("click",()=>{
    let node=null; walk(P.tree,n=>{ if(n.key===h.dataset.key) node=n; }); if(!node) return;
    if(!node.mark && node.inh>0 && node.inh===labNum(P.markMode)){
      toast(`This branch is already in clade $${node.inh}: the $ mark on the branch leading to the clade covers every branch below it. To remove the clade, click that marked branch.`); return; }
    node.mark = node.mark===P.markMode ? null : P.markMode;
    const red = node.mark ? pruneRedundantMarks(P.tree) : 0;
    if(red) toast(`${red} mark${red>1?"s":""} inside this clade ${red>1?"were":"was"} removed: ${node.mark} on the clade's stem already covers every branch below it.`);
    pBuild();
  }));
  $("pNewick").textContent = toNewick(P.tree, {lengths: keepLengths()});
}

/* the list of codeml runs + files for the current inputs */
function buildPlan(){
  P.plan=null;
  if(!P.aln || !P.tree) return;
  const gene=safeName($("pGene").value || "gene");
  const icode=+$("pIcode").value, CF=+$("pCF").value, cleandata=+$("pClean").value, fixBL=+$("pFixBL").value, smallDiff=$("pSmall").value.trim()||"1e-7";
  const adv={estFreq:+$("pEstFreq").value, fixKappa:+$("pFixKappa").value, kappa:$("pKappa").value.trim()||"2", method:+$("pMethod").value, getSE:+$("pGetSE").value, rateAnc:+$("pRateAnc").value, verbose:+$("pVerbose").value};
  // alignment as PHYLIP (sequential, name on its own line), optional trailing-stop trim
  let seqs=P.aln.seqs.slice(); let L=P.aln.len;
  if(P.trimLastStop){ L-=3; seqs=seqs.map(s=>s.slice(0,L)); }
  const phy = `  ${P.aln.names.length}  ${L}\n\n` + P.aln.names.map((n,i)=>`${n}\n${seqs[i].match(/.{1,60}/g).join("\n")}\n`).join("\n");
  const hasLen=hasLengths(P.tree);
  const files = {}; files[`${gene}.phy`]=phy;
  const runs=[]; const base = {seqfile:`../../${gene}.phy`, CodonFreq:CF, icode, cleandata, fixBL, smallDiff, ...adv};
  const marks=[]; walk(P.tree,(n,p)=>{ if(p && /^[#$]1$/.test(n.mark||"")) marks.push(n.mark); });
  if($("anaBranch").checked){
    // branch models: M0 (one ω) vs two-ratio / multi-ratio (model = 2, NSsites = 0) on the labelled tree
    let K=0; walk(P.tree,(n,p)=>{ if(p) K=Math.max(K,labNum(n.mark)); });
    files[`${gene}_branch.tree`] = `  ${P.aln.names.length}  1\n\n${toNewick(P.tree,{lengths:keepLengths()})}\n`;
    if(!files[`${gene}.tree`]) files[`${gene}.tree`] = `  ${P.aln.names.length}  1\n\n${toNewick(P.tree,{lengths:keepLengths(), marks:false})}\n`;
    const bbase={...base, NSsites:0};
    runs.push({key:"br_M0", role:"br_M0", label:"M0 · one ratio (null)", ctlName:"br_M0.ctl", ctl:ctlText({...bbase, title:"Branch models: one-ratio model M0 (null)", treefile:`../../${gene}.tree`, model:0, fix_omega:0, omega:0.5})});
    runs.push({key:"br_two", role:"br_two", label:K>1?`${K+1}-ratio model (ω₀${Array.from({length:K},(_,i)=>`, ω${i+1}`).join("")})`:"Two-ratio model (ω₀, ω₁)", ctlName:"br_two.ctl", ctl:ctlText({...bbase, title:`Branch model: ${K+1} ratios (background and ${K} marked branch type${K>1?"s":""})`, treefile:`../../${gene}_branch.tree`, model:2, fix_omega:0, omega:0.5})});
    if($("pBrFix1").checked && K===1) runs.push({key:"br_fix1", role:"br_fix1", label:"Two-ratio, ω₁ = 1 fixed (null)", ctlName:"br_fix1.ctl", ctl:ctlText({...bbase, title:"Branch model: two ratios with the foreground omega fixed at 1 (null for omega1 > 1)", treefile:`../../${gene}_branch.tree`, model:2, fix_omega:1, omega:1})});
    if($("pBrFree").checked) runs.push({key:"br_free", role:"br_free", label:"Free-ratio model (one ω per branch)", ctlName:"br_free.ctl", ctl:ctlText({...bbase, title:"Branch model: free ratios (model = 1)", treefile:`../../${gene}.tree`, model:1, fix_omega:0, omega:0.5})});
  }
  if($("anaBS").checked){
    files[`${gene}_fg.tree`] = `  ${P.aln.names.length}  1\n\n${toNewick(P.tree,{lengths:keepLengths(), markOk:m=>labNum(m)===1})}\n`;
    const ws=[...new Set($("pOmegas").value.split(/[,\s]+/).map(Number).filter(x=>x>0&&isFinite(x)))]; if(!ws.length) ws.push(0.5);
    ws.forEach(w=>{ const key=`bs_alt_w${w}`; runs.push({key, role:"bs_alt", omega0:w, label:`H1 · Model A (start ω ${w})`, ctlName:`${key}.ctl`,
      ctl: ctlText({...base, title:`Branch-site Model A (alternative), starting omega = ${w}`, treefile:`../../${gene}_fg.tree`, model:2, NSsites:2, fix_omega:0, omega:w, note:"Model A"})}); });
    runs.push({key:"bs_null", role:"bs_null", label:"H0 · Model A null (ω₂ = 1)", ctlName:"bs_null.ctl",
      ctl: ctlText({...base, title:"Branch-site Model A null (null hypothesis), omega2 = 1 fixed", treefile:`../../${gene}_fg.tree`, model:2, NSsites:2, fix_omega:1, omega:1, note:"Model A"})});
    if(!marks.length) P.planErr="Branch-site analysis needs a foreground (#1) mark.";
  }
  if($("anaSite").checked){
    files[`${gene}.tree`] = `  ${P.aln.names.length}  1\n\n${toNewick(P.tree,{lengths:keepLengths(), marks:false})}\n`;
    const ns=[...$("pNS").querySelectorAll("input:checked")].map(x=>x.value); const sw=$("pSiteW").value.trim()||"0.5";
    const nums=ns.filter(x=>x!=="8a");
    const sbase={...base, treefile:`../../${gene}.tree`, model:0, fix_omega:0, omega:sw};
    // a single-model run takes ncatG from the ctl; set it to what the NSsites batch run uses (M3: 3, M7/M8: 10 beta classes)
    const n3=Math.round(+$("pNcat3").value)||3, nb=Math.round(+$("pNcatB").value)||10; const NCAT={"3":n3,"7":nb,"8":nb};
    if($("pSplit").checked) nums.forEach(k=>runs.push({key:`site_M${k}`, role:"site", ns:+k, label:`${MLAB[k]} · ${MODEL_TITLE[k]}`, ctlName:`site_M${k}.ctl`, ctl:ctlText({...sbase, title:`Site model ${MLAB[k]}`, NSsites:k, ncatG:NCAT[k]})}));
    else if(nums.length) runs.push({key:"site_all", role:"site", label:`${nums.map(k=>MLAB[k]).join(" · ")} (single batch)`, ctlName:"site_all.ctl", ctl:ctlText({...sbase, title:`Site models ${nums.map(k=>MLAB[k]).join(", ")}`, NSsites:nums.join(" ")})});
    if(ns.includes("8a")) runs.push({key:"site_M8a", role:"site_m8a", ns:8, label:"M8a · beta & ω = 1", ctlName:"site_M8a.ctl", ctl:ctlText({...sbase, title:"Site model M8a (null for M8, omega = 1 fixed)", NSsites:8, fix_omega:1, omega:1, ncatG:nb})});
  }
  if($("anaClade").checked){
    // clade model C (model = 3, NSsites = 2) on the labelled tree; null M2a_rel (NSsites = 22) on the unlabelled tree
    files[`${gene}_clade.tree`] = `  ${P.aln.names.length}  1\n\n${toNewick(P.tree,{lengths:keepLengths()})}\n`;
    if(!files[`${gene}.tree`]) files[`${gene}.tree`] = `  ${P.aln.names.length}  1\n\n${toNewick(P.tree,{lengths:keepLengths(), marks:false})}\n`;
    const cw=[...new Set($("pCladeOmegas").value.split(/[,\s]+/).map(Number).filter(x=>x>0&&isFinite(x)))]; if(!cw.length) cw.push(0.5);
    const cbase={...base, fix_omega:0};
    const add=(role,key,label,title,o)=>runs.push({key, role, omega0:o.omega, label, ctlName:`${key}.ctl`, ctl:ctlText({...cbase, title, ...o})});
    cw.forEach(w=>{
      add("cl_C",`clade_C_w${w}`,`Clade model C (start ω ${w})`,`Clade model C (model = 3, NSsites = 2), starting omega = ${w}`,{treefile:`../../${gene}_clade.tree`, model:3, NSsites:2, omega:w, note:"clade model C (3 site classes)"});
      add("cl_C0",`clade_M2arel_w${w}`,`M2a_rel · null for C (start ω ${w})`,`Site model M2a_rel (null for clade model C), starting omega = ${w}`,{treefile:`../../${gene}.tree`, model:0, NSsites:22, omega:w, note:"M2a_rel (Weadick & Chang 2012)"}); });
  }
  runs.forEach(r=>{ files[`ctl/${r.ctlName}`]=r.ctl; });
  P.plan={gene, files, runs, phy};
}
function renderPlan(){
  const tabs=$("pFileTabs"), view=$("pFileView");
  const errs=P.notes.filter(n=>n[0]==="err");
  P.planErr=null;
  if(P.plan && $("anaBS").checked){ let m=false; walk(P.tree,(n,p)=>{ if(p && /^[#$]1$/.test(n.mark||"")) m=true; }); if(!m) P.planErr="Branch-site analysis needs a foreground (#1) mark."; }
  if(!P.plan){ tabs.innerHTML=""; view.textContent="The codeml input files appear here once a codon alignment and a tree are added."; $("pFilesSub").textContent=""; }
  else {
    const names=Object.keys(P.plan.files).concat(["run_codeml.sh"]);
    if(!names.includes(P.fileSel)) P.fileSel = names.find(n=>n.endsWith(".ctl")) || names[0];
    tabs.innerHTML = names.map(n=>`<button type="button" data-f="${esc(n)}" aria-pressed="${n===P.fileSel}">${esc(n.replace(/^ctl\//,""))}</button>`).join("");
    view.textContent = P.fileSel==="run_codeml.sh" ? runScript(P.plan) : P.plan.files[P.fileSel];
    $("pFilesSub").textContent = `${P.plan.runs.length} codeml runs`;
  }
  const blocked = !P.plan || errs.length || P.planErr || !P.plan.runs.length;
  $("pRun").disabled = !!blocked; $("pZip").disabled = !P.plan;
  $("pRunHint").textContent = !P.plan ? "" : errs.length ? "Fix the errors above first." : P.planErr ? P.planErr : estimateHint(P.plan);
}
function estimateHint(plan){
  const n=P.aln.names.length, c=P.aln.len/3; const units=n*c/2000;
  const per = plan.runs.map(r=> r.role.startsWith("bs") ? 1.2*units : r.key==="site_all" ? 6*units : 1.2*units);
  const par=+$("rPar").value||2; const tot = per.reduce((a,b)=>a+b,0)/Math.min(par, plan.runs.length);
  const lo=Math.max(0.2,tot*0.4), hi=Math.max(0.5,tot*2);
  return `${plan.runs.length} runs, ${Math.min(par,plan.runs.length)} at a time. Rough estimate: ${lo<1?"under 1":Math.round(lo)}–${Math.round(hi)} min (varies a lot with the data).`;
}
function runScript(plan){
  return `#!/usr/bin/env bash
# codeml run script written by PAML AI Assistant
# Usage: in this folder run  bash run_codeml.sh   (codeml must be on your PATH)
set -e
cd "$(dirname "$0")"
for ctl in ctl/*.ctl; do
  name=$(basename "$ctl" .ctl)
  mkdir -p "out/$name"
  ( cd "out/$name" && codeml "../../$ctl" > log.txt 2>&1 && echo "done: $name" ) &
done
wait
echo "All runs finished. Results: out/*/mlc"
`;
}
function initPrepare(){
  renderPSlots();
  const drop=$("pDrop");
  ["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); if(ev==="dragleave" && drop.contains(e.relatedTarget)) return; drop.classList.remove("over"); }));
  const take = async files => { const skipped=[]; const got=[];
    for(const f of files){ const t=await f.text(); got.push([f, t, classifyInput(t)]); }
    // unaligned CDS → switch to pal2nal mode automatically
    if(P.mode==="codon" && got.some(g=>g[2]==="cds")){ setMode("p2n"); toast("Unaligned CDS detected; switched to “Build with pal2nal”."); }
    for(const [f,t,k0] of got){ let k=k0; if(P.mode==="p2n" && (k==="codon"||k==="cds")) k="cds";
      if(k==="codon"||k==="prot"||k==="tree"||k==="cds") pSet(k,t,f.name); else skipped.push(f.name+(k==="mlc"?" (put mlc files in the results or summary tabs)":k==="ctl"?" (use “Run your own control file” on the Run tab for ctl files)":"")); }
    renderPSlots(); pBuild(); if(skipped.length) toast("Skipped: "+skipped.join(", "), 5000); };
  drop.addEventListener("drop",e=>{ const fs=[...(e.dataTransfer?.files||[])]; if(fs.length) take(fs); });
  $("pMulti").addEventListener("change",e=>{ take([...e.target.files]); e.target.value=""; });
  $("pSlots").addEventListener("change",async e=>{ const inp=e.target.closest("input[type=file]"); if(!inp?.files[0]) return; const f=inp.files[0]; pSet(inp.dataset.k, await f.text(), f.name); renderPSlots(); pBuild(); });
  $("pSlots").addEventListener("click",e=>{ const b=e.target.closest("button"); if(!b) return;
    if(b.dataset.paste){ const w=$("ppw_"+b.dataset.paste); w.hidden=!w.hidden; if(!w.hidden) $("pta_"+b.dataset.paste).focus(); }
    if(b.dataset.apply){ const k=b.dataset.apply, v=$("pta_"+k).value; if(v.trim()){ pSet(k,v,"Pasted text"); renderPSlots(); pBuild(); } }
    if(b.dataset.del){ delete P.text[b.dataset.del]; delete P.src[b.dataset.del]; if(b.dataset.del==="tree") P.tree=null; renderPSlots(); pBuild(); } });
  $("pMode").addEventListener("click",e=>{ const b=e.target.closest("button"); if(!b||b.dataset.v===P.mode) return; setMode(b.dataset.v); pBuild(); });
  ["p2nNogap","p2nNomis","p2nNostop"].forEach(id=>$(id).addEventListener("change",pBuild));
  $("p2nSaveFa").addEventListener("click",()=>{ if(P.p2n?.fasta) saveFile(`${safeName($("pGene").value||"gene")}_pal2nal.fasta`, P.p2n.fasta); });
  $("p2nSavePhy").addEventListener("click",()=>{ if(P.p2n?.phylip) saveFile(`${safeName($("pGene").value||"gene")}_pal2nal.phy`, P.p2n.phylip); });
  $("p2nTranslate").addEventListener("click",()=>{ const c=P.p2nCds; if(!c) return; const icode=+$("pIcode").value;
    const fa=c.names.map((n,i)=>{ const dna=c.seqs[i].replace(/[^A-Za-z]/g,"").toUpperCase(); let best="",bf=0; for(let f=0;f<3;f++){ const t=translateCodons(dna.slice(f),icode); const orf=t.split("*").reduce((a,b)=>b.length>a.length?b:a,""); if(orf.length>best.length){ best=orf; bf=f; } } return `>${n}\n${(best.match(/.{1,60}/g)||[""]).join("\n")}`; }).join("\n")+"\n";
    saveFile(`${safeName($("pGene").value||"gene")}_translated.fasta`, fa); toast("Saved the translation of the longest open reading frame. Align it, then add it as the protein alignment.", 4500); });
  $("pFileTabs").addEventListener("click",e=>{ const b=e.target.closest("button[data-f]"); if(!b) return; P.fileSel=b.dataset.f; renderPlan(); });
  $("pMarkMode").addEventListener("click",e=>{ const b=e.target.closest("button"); if(!b) return; setMarkSym(b.dataset.v); });
  // clade model C is about whole clades: ticking it (without branch-site or branch models) switches the tree to Clade $ marks
  $("anaClade").addEventListener("change",()=>{ if($("anaClade").checked && !$("anaBS").checked && !$("anaBranch").checked) setMarkSym("$"); });
  $("pMarkNum").addEventListener("change",e=>{ P.markNum=+e.target.value||1; P.markMode=P.markSym+P.markNum; });
  $("pMarkClear").addEventListener("click",()=>{ if(P.tree){ walk(P.tree,n=>{ n.mark=null; }); pBuild(); } });
  $("pStrip").addEventListener("change",pBuild);
  $("pUnroot").addEventListener("change",()=>{ P.treeRaw=null; P.keepMarks=true; pBuild(); P.keepMarks=false; });
  $("pGene").addEventListener("input",()=>{ $("pGene").dataset.auto="0"; buildPlan(); renderPlan(); });
  ["anaBranch","pBrFix1","pBrFree","anaBS","anaSite","anaClade","pCladeOmegas","pSplit","pCF","pIcode","pClean","pFixBL","pOmegas","pSiteW","pSmall","pEstFreq","pFixKappa","pKappa","pMethod","pNcat3","pNcatB","pGetSE","pRateAnc","pVerbose"].forEach(id=>$(id).addEventListener("change",pBuild));
  $("pNS").addEventListener("change",pBuild);
  // Load example: the branch-site example, or the clade / branch example when only that analysis is ticked
  $("pExample").addEventListener("click",()=>{ const bs=$("anaBS").checked;
    loadPrepExample(!bs && $("anaClade").checked ? "clade" : !bs && $("anaBranch").checked ? "branch" : "bs"); });
  $("pClear").addEventListener("click",()=>{ P.text={}; P.src={}; P.tree=null; P.p2n=null; $("pGene").value=""; renderPSlots(); pBuild(); });
  setMode("codon");
  $("pZip").addEventListener("click",()=>{ if(!P.plan) return; const g=P.plan.gene; const files=Object.entries(P.plan.files).map(([n,d])=>({name:`${g}/${n}`, data:d}));
    files.push({name:`${g}/run_codeml.sh`, data:runScript(P.plan)});
    if(P.text.prot) files.push({name:`${g}/${g}_protein${/^>/.test(P.text.prot.trim())?".fasta":".txt"}`, data:P.text.prot});
    if(P.mode==="p2n" && P.p2n?.fasta){ files.push({name:`${g}/${g}_pal2nal.fasta`, data:P.p2n.fasta}); if(P.text.cds) files.push({name:`${g}/${g}_cds.fasta`, data:P.text.cds}); }
    files.push({name:`${g}/README.txt`, data:`codeml input files written by PAML AI Assistant\n\n1) Make sure codeml (PAML 4.10.x) is on your PATH.\n2) In this folder run  bash run_codeml.sh . Each ctl writes its results to out/<name>/.\n3) Load out/*/mlc into the results or multi-gene summary tabs of PAML AI Assistant.\n\nRuns:\n${P.plan.runs.map(r=>`  ctl/${r.ctlName}  —  ${r.label}`).join("\n")}\n`});
    saveFile(`${g}_codeml.zip`, makeZip(files)); });
  $("pRun").addEventListener("click",()=>{ if(!P.plan) return; const job=createJob(); location.hash="#run"; startQueue(); toast(`${job.name}: ${job.runs.length} runs queued.`); });
  pBuild();
}
/* Examples from the PAML tutorial "Beginner's guide on the use of PAML to detect positive selection"
   (Álvarez-Carretero, Kapli & Yang 2023, github.com/abacus-gene/paml-tutorial): Mx genes of 10 mammals and 2 birds,
   duck and chicken branches as foreground, CodonFreq = 7 (FMutSel) with observed frequencies as in the tutorial.
   In "Build with pal2nal" mode the example is the tutorial's protein alignment (MAFFT) and the unaligned CDS. */
async function loadPrepExample(kind){
  // kind: "bs" (default: branch-site, duck and chicken #1), "branch" (branch models, same marks),
  // "clade" (clade model C vs M2a_rel, primates $1). The trees are rooted between mammals and birds; Prepare unroots them.
  kind = kind==="branch"||kind==="clade" ? kind : "bs";
  const p2n = P.mode==="p2n" && kind==="bs";
  if(p2n){ P.text={prot:EXAMPLE.p2n_prot, cds:EXAMPLE.p2n_cds, tree:EXAMPLE.p2n_tree};
    P.src={prot:"Example · Mx protein alignment, 12 species (PAML tutorial, MAFFT)", cds:"Example · Mx CDS, unaligned (PAML tutorial)", tree:"Example · duck and chicken #1 (PAML tutorial)"}; }
  else{ setMode("codon"); P.text={codon:EXAMPLE.codon, tree:kind==="clade"?EXAMPLE.clade_tree:EXAMPLE.tree, prot:EXAMPLE.prot};
    P.src={codon:"Example · Mx genes, 10 mammals + 2 birds (PAML tutorial)", tree:kind==="clade"?"Example · primates $1 (rooted between mammals and birds)":"Example · duck and chicken #1 (rooted between mammals and birds)", prot:"Example · Mx protein alignment (PAML tutorial, MAFFT)"}; }
  P.treeRaw=null; P.keepMarks=false;
  $("pGene").value="Mx"; $("pGene").dataset.auto="0"; $("pOmegas").value="0.5, 1.5";
  $("pCF").value="7"; $("pEstFreq").value="0";
  $("anaBS").checked = kind==="bs"; $("anaBranch").checked = kind==="branch"; $("anaClade").checked = kind==="clade";
  if(kind!=="bs") $("anaSite").checked=false;
  if(kind==="branch"){ $("pBrFix1").checked=true; $("pBrFree").checked=true; }
  if(kind==="clade") $("pCladeOmegas").value="0.5, 1.5, 3";
  setMarkSym(kind==="clade" ? "$" : "#");
  renderPSlots(); pBuild();
}

/* ======================================================================
   2. RUN
   ====================================================================== */
const JOBS = new Map();     // id -> job
const LIVE = new Map();     // "job:run" -> {ctrl, log, last, start}
let RUN_OPEN = null;        // "job:run" whose log is expanded
function createJob(){
  const pl=P.plan; const id=uid();
  const job = { id, name:pl.gene, created:Date.now(), status:"queued",
    analyses:{branch:$("anaBranch").checked, bs:$("anaBS").checked, site:$("anaSite").checked, clade:$("anaClade").checked},
    cladeTypes: (()=>{ const L=new Set(); if(P.tree) walk(P.tree,(n,p)=>{ if(p && labNum(n.mark)>0) L.add(labNum(n.mark)); }); return L.size; })(),
    files:Object.fromEntries(Object.entries(pl.files).filter(([n])=>!n.startsWith("ctl/"))),
    prot:P.text.prot||null, protSrc:P.src.prot||null, codonSrc: P.mode==="p2n" ? `pal2nal (${[$("p2nNogap").checked?"-nogap":"",$("p2nNomis").checked?"-nomismatch":"",$("p2nNostop").checked?"-nostop":""].filter(Boolean).join(" ")||"no filters"})` : (P.src.codon||""),
    settings:{CodonFreq:+$("pCF").value, icode:+$("pIcode").value, cleandata:+$("pClean").value, fixBL:+$("pFixBL").value, split:$("pSplit").checked, estFreq:+$("pEstFreq").value, method:+$("pMethod").value},
    runs: pl.runs.map(r=>({...r, status:"queued"})) };
  JOBS.set(id, job); DB.put(job); renderRun(); renderHomeJobs(); refreshPickers();
  return job;
}
function runCwdFiles(job, run){
  // codeml runs "inside" out/<run>/; inputs are addressed as ../../file, which the shim maps by basename
  const f={...job.files}; f[run.ctlName]=run.ctl;
  if(run.after){ const dep=job.runs.find(x=>x.key===run.after); if(dep?.outputs?.["out.BV"]) f["in.BV"]=dep.outputs["out.BV"]; }
  return f;
}
let wakeLock=null;
async function keepAwake(on){
  if(window.pamlDesktop){ window.pamlDesktop.keepAwake(on); return; }   // desktop app: keep the computer from sleeping
  try{ if(on && !wakeLock && navigator.wakeLock && document.visibilityState==="visible"){ wakeLock=await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release",()=>{ wakeLock=null; }); }
       if(!on && wakeLock){ await wakeLock.release(); wakeLock=null; } }catch(_){}
}
function activeCount(){ return LIVE.size; }
function queued(){ const q=[]; for(const j of JOBS.values()) for(const r of j.runs) if(r.status==="queued"){
    if(r.after){ const dep=j.runs.find(x=>x.key===r.after);   // e.g. MCMC runs wait for the Hessian step (in.BV)
      if(!dep || ["error","cancelled","interrupted"].includes(dep.status)){ r.status="error"; r.error="The step it depends on did not finish."; finishJobIfDone(j); continue; }
      if(dep.status!=="done") continue; }
    q.push([j,r]); } return q; }
async function startQueue(){
  try{ await Engine.ready; }catch(_){ toast("The codeml engine failed to load, so runs cannot start."); return; }
  if(queued().some(([,r])=>r.prog==="mcmctree")){ try{ await Engine.loadDating(); }catch(e){ toast("MCMCtree could not be loaded: "+e.message); return; } }
  const par=+$("rPar").value||1;
  for(const [job,run] of queued()){
    if(activeCount()>=par) break;
    launch(job, run);
  }
  updateBusy();
}
function launch(job, run){
  const id=`${job.id}:${run.key}`; run.status="running"; run.start=Date.now(); job.status="running";
  const live={log:[], partial:"", last:"", start:run.start};
  const onLog = text => { const s=live.partial+text; const parts=s.split(/\r\n|\n|\r/); live.partial=parts.pop(); for(const p of parts){ if(p.trim()){ live.log.push(p); live.last=p; } } if(live.partial.trim()) live.last=live.partial; if(live.log.length>600) live.log.splice(0, live.log.length-400); scheduleRunRender(); };
  live.ctrl = Engine.run({ctlName: run.ctlName, files: runCwdFiles(job, run), onLog, prog: run.prog||"codeml"});
  LIVE.set(id, live); renderRun();
  live.ctrl.promise.then(res=>{
    run.ms=Date.now()-run.start; run.exit=res.code; run.outputs=res.files||{};
    if(run.prog==="mcmctree"){   // MCMCtree: the Hessian step must give out.BV, an MCMC run FigTree.tre
      ["tmp0001.txt","tmp0002.txt","tmp0003.txt","tmp0004.txt","tmp0005.txt","2base.t","in.basemlg","lnf","rub","rst1","rates"].forEach(k=>{ delete run.outputs[k]; });
      const ok = !res.err && res.code===0 && (run.usedata===3 ? !!run.outputs["out.BV"] : !!run.outputs["FigTree.tre"]);
      if(ok) run.status="done"; else { run.status="error"; run.error = res.err || lastErrorLine(live.log) || `mcmctree exited with code ${res.code}.`;
        if(live.log.some(l=>/strange calibration|minimun age/.test(l))) run.error="Calibrations conflict: a node’s minimum age is older than the maximum age of a node above it (often the Root age). Check the calibrations and Root age on the Set up tab."; }
      return; }
    const outName=((run.ctl.match(/^\s*outfile\s*=\s*(\S+)/m)||[])[1]||"mlc").replace(/^.*[\\/]/,"");
    if(outName!=="mlc" && run.outputs[outName]!=null){ run.outputs.mlc=run.outputs[outName]; delete run.outputs[outName]; run.mlcName=outName; }
    const mlc=run.outputs.mlc || ""; const L=lnLof(mlc);
    if(res.err){ run.status="error"; run.error=res.err; }
    else if(L && /Time used/.test(mlc)){ run.status="done"; run.lnL=L.lnL; run.np=L.np; }
    else { run.status="error"; run.error = lastErrorLine(live.log) || `codeml exited with code ${res.code}.`; }
  }).catch(e=>{ run.ms=Date.now()-run.start; run.status = e.cancelled ? "cancelled" : "error"; run.error=e.message; })
  .finally(()=>{
    run.logTail = live.log.slice(-200).join("\n") + (live.partial?("\n"+live.partial):"");
    LIVE.delete(id); finishJobIfDone(job); DB.put(job); renderRun(); renderHomeJobs(); refreshPickers(); startQueue();
  });
}
function lastErrorLine(lines){ for(let i=lines.length-1;i>=Math.max(0,lines.length-30);i--){ if(/error|Error|ERROR|not found|cannot|can't|stop codon|mismatch/i.test(lines[i])) return lines[i].trim(); } return null; }
function finishJobIfDone(job){
  if(job.runs.some(r=>r.status==="queued"||r.status==="running")) return;
  job.status = job.runs.every(r=>r.status==="done") ? "done" : job.runs.some(r=>r.status==="done") ? "partial"
    : job.runs.some(r=>r.status==="cancelled") && job.runs.every(r=>["cancelled","error","interrupted"].includes(r.status)) && !job.runs.some(r=>r.status==="error"&&r.error&&r.error!=="The step it depends on did not finish.") ? "interrupted" : "error";
  job.finished=Date.now();
  if(job.status!=="error"){ notifyDone(job); }
}
function notifyDone(job){ const s=jobSummary(job); try{ window.pamlDesktop?.notify(`${job.name} finished`, job.kind==="dating" ? "MCMCtree runs are done." : s.bs ? `branch-site p = ${fmtP(s.bs.p)}` : "codeml runs are done."); }catch(_){} toast(`${job.name} finished${s.bs?` · branch-site p = ${fmtP(s.bs.p)}`:""}`, 4000); if(document.hidden){ const old=document.title; document.title=`✓ ${job.name} done · PAML AI Assistant`; const back=()=>{ document.title=old; document.removeEventListener("visibilitychange",back); }; document.addEventListener("visibilitychange",back); } }
function updateBusy(){
  const n=activeCount(), q=queued().length;
  $("runCount").hidden = !(n+q); $("runCount").textContent = n+q;
  if(Engine.module){ if(n) setEngine("busy",`${n} running${q?` · ${q} queued`:""}`); else setEngine("ok", Engine.native ? "PAML ready · native" : "PAML ready"); }
  keepAwake(n>0);
}
let rrT=null; function scheduleRunRender(){ if(rrT) return; rrT=requestAnimationFrame(()=>{ rrT=null; renderRunLive(); }); }
/* summaries from finished runs */
function jobSummary(job){
  const out={};
  const alts=job.runs.filter(r=>r.role==="bs_alt"&&r.status==="done"), nul=job.runs.find(r=>r.role==="bs_null"&&r.status==="done");
  if(alts.length){
    const best=alts.reduce((a,b)=>b.lnL>a.lnL?b:a); const c=bsClasses(best.outputs.mlc);
    const spread = Math.max(...alts.map(a=>a.lnL))-Math.min(...alts.map(a=>a.lnL));
    out.bs={best, alts, nul, w2:c?c.fg[2]:null, p2:c?c.prop[2]+c.prop[3]:null, spread, nBEB: parseSites(best.outputs.mlc.split("\n"),/Bayes Empirical Bayes \(BEB\)/).filter(s=>s.pp>=0.95).length};
    if(nul){ const raw=2*(best.lnL-nul.lnL), stat=Math.max(0,raw); Object.assign(out.bs,{raw, stat, p:chi2sf(stat,1), pmix:0.5*chi2sf(stat,1)}); }
  }
  const siteRuns=job.runs.filter(r=>(r.role==="site"||r.role==="site_m8a")&&r.status==="done");
  if(siteRuns.length){ const models={}; siteRuns.forEach(r=>{ const bl=siteBlocks(r.outputs.mlc); bl.forEach(b=>{ const k = r.role==="site_m8a" ? "8a" : (r.ns!=null && bl.length===1) ? String(r.ns) : b.key; if(!models[k]||b.lnL>models[k].lnL) models[k]=b; }); });
    out.site={models, lrts:siteLRTs(models)}; }
  const cl={};
  [["C","cl_C","cl_C0","Clade model C","M2a_rel"]].forEach(([k,ra,rn,name,nullName])=>{
    const A=job.runs.filter(r=>r.role===ra&&r.status==="done"&&r.lnL!=null), N=job.runs.filter(r=>r.role===rn&&r.status==="done"&&r.lnL!=null);
    if(!A.length && !N.length) return;
    const top=a=>a.length?a.reduce((x,y)=>y.lnL>x.lnL?y:x):null, spr=a=>a.length>1?Math.max(...a.map(r=>r.lnL))-Math.min(...a.map(r=>r.lnL)):0;
    const o={key:k, name, nullName, alts:A, nulls:N, best:top(A), bnull:top(N), spread:spr(A), spreadNull:spr(N)};
    if(o.best){ o.classes=cladeClasses(o.best.outputs.mlc); o.beb=cladeBEB(o.best.outputs.rst||""); }
    if(o.best && o.bnull){ o.df = (o.best.np!=null && o.bnull.np!=null && o.best.np>o.bnull.np) ? o.best.np-o.bnull.np : (job.cladeTypes||1);
      o.raw=2*(o.best.lnL-o.bnull.lnL); o.stat=Math.max(0,o.raw); o.p=chi2sf(o.stat,o.df); }
    cl[k]=o; });
  if(Object.keys(cl).length) out.clade=cl;
  // branch models
  const BR=k=>job.runs.find(r=>r.role===k&&r.status==="done"&&r.lnL!=null);
  const m0=BR("br_M0"), two=BR("br_two"), fix1=BR("br_fix1"), free=BR("br_free");
  if(m0||two||fix1||free){
    const b={m0, two, fix1, free, tests:[]};
    if(two){ b.omegas=branchOmegas(two.outputs.mlc); b.trees=branchTrees(two.outputs.mlc); }
    if(free) b.freeTrees=branchTrees(free.outputs.mlc);
    const lrt=(name,alt,nul,dfDefault,what)=>{ if(!alt||!nul) return; const raw=2*(alt.lnL-nul.lnL), stat=Math.max(0,raw);
      const df=(alt.np!=null&&nul.np!=null&&alt.np>nul.np)?alt.np-nul.np:dfDefault; b.tests.push({name, raw, stat, df, p:chi2sf(stat,df), what}); };
    lrt("Two-ratio vs M0", two, m0, job.cladeTypes||1, "ω differs between marked and background branches");
    lrt("ω₁ = 1 vs two-ratio", two, fix1, 1, "ω on the foreground differs from 1");
    lrt("Free-ratio vs M0", free, m0, null, "ω differs among branches");
    out.branch=b;
  }
  return out;
}
/* branch models: "w (dN/dS) for branches:" (one ω per branch type) and the per-branch trees (ω, dN, dS) */
function branchOmegas(t){ const m=String(t||"").match(/w \(dN\/dS\) for branches:\s+([^\n]+)/); return m ? m[1].trim().split(/\s+/).map(Number) : null; }
function branchTrees(t){
  const T=String(t||"").replace(/\r/g,"");
  const grab=h=>{ const i=T.indexOf(h); if(i<0) return null; const line=T.slice(i+h.length).split("\n").find(l=>l.trim().startsWith("(")); try{ const tr=parseNewick(line); setParents(tr); return tr; }catch(_){ return null; } };
  const W=grab("w ratios as node labels:"), dN=grab("dN tree:"), dS=grab("dS tree:");
  if(!W) return null;
  const rows=[]; const dn=new Map(), ds=new Map();
  if(dN) walk(dN,(n,p)=>{ if(p) dn.set(n.key,n.len); }); if(dS) walk(dS,(n,p)=>{ if(p) ds.set(n.key,n.len); });
  walk(W,(n,p)=>{ if(!p) return; const w=n.mark ? parseFloat(String(n.mark).slice(1)) : null; n.w=w; rows.push({key:n.key, tips:tipsOf(n).map(x=>x.name), w, dN:dn.get(n.key), dS:ds.get(n.key)}); });
  return {tree:W, rows};
}
/* clade models: ω table ("proportion" and "branch type k:" rows) and per-site BEB class probabilities from rst */
function cladeClasses(t){
  const L=String(t||"").replace(/\r/g,"").split("\n"); const i=L.findIndex(l=>/MLEs of dN\/dS \(w\) for site classes/.test(l)); if(i<0) return null;
  let prop=null; const types=[];
  for(let k=i+1;k<Math.min(L.length,i+30);k++){ const l=L[k]; let m;
    if((m=l.match(/^\s*proportion\s+(.*)$/))) prop=m[1].trim().split(/\s+/).map(Number);
    else if((m=l.match(/^\s*branch type\s+(\d+):\s+(.*)$/))) types[+m[1]]=m[2].trim().split(/\s+/).map(Number);
    else if(types.length && !l.trim()) break; }
  return prop && types.length ? {prop, types} : null;
}
function cladeBEB(rst){
  const L=String(rst||"").replace(/\r/g,"").split("\n"); const i=L.findIndex(l=>/Bayes Empirical Bayes \(BEB\) probabilities for/.test(l)); if(i<0) return [];
  const out=[];
  for(let k=i+1;k<L.length;k++){ const m=L[k].match(/^\s*(\d+)\s+(\S)\s+((?:[\d.]+\s+)+)\(\s*(\d+)\)/);
    if(m){ out.push({site:+m[1], aa:m[2], pp:m[3].trim().split(/\s+/).map(Number), cls:+m[4]}); continue; }
    if(out.length && L[k].trim()) break; }
  return out;
}
/* texts to hand to the viewers */
function viewerPayload(job, which){
  const phy=job.files[`${job.name}.phy`]||Object.entries(job.files).find(([n])=>n.endsWith(".phy"))?.[1]||"";
  let prot=job.prot, protSrc=job.protSrc;
  if(!prot && phy){ try{ const a=parseAlignment(phy); prot=a.names.map((n,i)=>`>${n}\n${translateCodons(a.seqs[i], job.settings?.icode||0)}`).join("\n")+"\n"; protSrc="translated codon alignment"; }catch(_){} }
  if(which==="bs"){ const s=jobSummary(job).bs; if(!s) return null;
    const texts={alt:s.best.outputs.mlc, codon:phy, prot}; const srcs={alt:`${job.name} · H1 (start ω ${s.best.omega0})`, codon:`${job.name}.phy`, prot:protSrc||""};
    if(s.nul){ texts.nul=s.nul.outputs.mlc; srcs.nul=`${job.name} · H0`; }
    const tr=job.files[`${job.name}_fg.tree`]; if(tr){ texts.tree=tr; srcs.tree=`${job.name}_fg.tree`; }
    return {texts, srcs, note:`Loaded results of “${job.name}” (${fmtDate(job.created)}) from run history.${s.alts.length>1?` Using the alternative run with the highest lnL (start ω ${s.best.omega0}) of ${s.alts.length}.`:""}`}; }
  if(which==="site"){ const runs=job.runs.filter(r=>r.role==="site"&&r.status==="done"); if(!runs.length) return null;
    const combined = runs.length===1 && runs[0].key==="site_all" ? runs[0].outputs.mlc
      : runs.sort((a,b)=>a.ns-b.ns).map((r,i)=>{ const body=r.outputs.mlc.replace(/^[ \t]*(?:NSsites[ \t]+)?Model[ \t]+\d+:[^\n]*\n/gm,""); return `${i?"\n\n":""}NSsites Model ${r.ns}: ${MODEL_TITLE[r.ns]}\n\n${body}`; }).join("");
    const texts={mlc:combined, codon:phy, prot}; const srcs={mlc:`${job.name} · site models`, codon:`${job.name}.phy`, prot:protSrc||""}
    const m8a=job.runs.find(r=>r.role==="site_m8a"&&r.status==="done"); if(m8a){ texts.mlc2=m8a.outputs.mlc; srcs.mlc2=`${job.name} · M8a`; }
    return {texts, srcs, note:`Loaded results of “${job.name}” (${fmtDate(job.created)}) from run history.`}; }
  return null;
}
function renderRun(){
  const box=$("rJobs"); const jobs=[...JOBS.values()].sort((a,b)=>b.created-a.created);
  const other=jobs.filter(j=>!jobInMode(j)).length; const mine=jobs.filter(jobInMode);
  if(!mine.length){ box.innerHTML=`<div class="empty-big"><b>No ${MODE==="mcmctree"?"MCMCtree":"codeml"} analyses yet</b>${MODE==="mcmctree"?"Add alignments, a rooted tree and calibrations on the Set up tab and press “Run MCMCtree”.":`Add an alignment and a tree on the Prepare tab and press “Run${window.pamlDesktop?"":" in browser"}”.`}${other?`<br><button type="button" data-switch="1" style="margin-top:10px">Show the ${other} ${MODE==="mcmctree"?"codeml":"MCMCtree"} job${other>1?"s":""}</button>`:""}</div>`; updateBusy(); return; }
  box.innerHTML = (other?`<p class="hint" style="margin:0 0 10px">${other} ${MODE==="mcmctree"?"codeml":"MCMCtree"} job${other>1?"s are":" is"} hidden. <button type="button" data-switch="1">Switch to ${MODE==="mcmctree"?"codeml":"MCMCtree"}</button></p>`:"") + mine.map(job=>{
    const s=jobSummary(job); const done=job.runs.filter(r=>r.status==="done").length;
    const stCls = job.status==="partial" ? "error" : job.status;
    const stTxt = {queued:"Queued", running:"Running", done:"Done", partial:"Partly failed", error:"Failed", interrupted:"Stopped"}[job.status]||job.status;
    let res="";
    if(s.bs && s.bs.p!=null) res+=`<div class="result-line"><span class="eyebrow">Branch-site</span><span>2ΔlnL <span class="v">${s.bs.stat.toFixed(3)}</span></span><span>p <span class="v ${s.bs.p<0.05?"sig":""}">${fmtP(s.bs.p)}</span></span><span class="muted">50:50 p ${fmtP(s.bs.pmix)}</span><span>ω₂ <span class="v">${fmtW(s.bs.w2)}</span></span><span>BEB P ≥ 0.95 <span class="v">${s.bs.nBEB}</span></span>${s.bs.alts.length>1?`<span class="muted">best lnL of ${s.bs.alts.length} starting ω (spread ${s.bs.spread.toFixed(3)})</span>`:""}</div>`;
    if(s.clade) Object.values(s.clade).forEach(c=>{ if(c.p==null) return; const last=c.classes?c.classes.types.map(w=>w[w.length-1]):null;
      res+=`<div class="result-line"><span class="eyebrow">${c.name}</span><span>vs ${c.nullName} · 2ΔlnL <span class="v">${c.stat.toFixed(3)}</span></span><span>df ${c.df}</span><span>p <span class="v ${c.p<0.05?"sig":""}">${fmtP(c.p)}</span></span>${last?`<span>divergent-class ω: ${last.map((w,i)=>`#${i} <span class="v">${fmtW(w)}</span>`).join(" · ")}</span>`:""}</div>`; });
    if(job.kind==="dating" && window.dtRunLine) res+=window.dtRunLine(job);
    if(s.branch && s.branch.tests.length) res+=`<div class="result-line"><span class="eyebrow">Branch models</span>${s.branch.tests.map(t=>`<span>${t.name} p <span class="v ${t.p<0.05?"sig":""}">${fmtP(t.p)}</span></span>`).join("")}${s.branch.omegas?`<span>${s.branch.omegas.map((w,i)=>`ω${i} <span class="v">${fmtW(w)}</span>`).join(" · ")}</span>`:""}</div>`;
    if(s.site && Object.keys(s.site.lrts).length) res+=`<div class="result-line"><span class="eyebrow">Site models</span>${Object.entries(s.site.lrts).map(([n,x])=>`<span>${n} p <span class="v ${x.p<0.05?"sig":""}">${fmtP(x.p)}</span></span>`).join("")}</div>`;
    const warn=[]; if(s.bs && s.bs.raw!=null && s.bs.raw<-1e-4) warn.push("The alternative lnL is below the null. Try other starting ω values.");
    if(s.bs && s.bs.spread>0.01) warn.push(`The alternative lnL differs by ${s.bs.spread.toFixed(3)} across starting ω values. Local optima exist; the highest lnL is used.`);
    if(s.clade) Object.values(s.clade).forEach(c=>{ if(c.raw!=null && c.raw<-1e-4) warn.push(`${c.name}: its lnL is below ${c.nullName}. Try more starting ω values.`);
      [[c.spread,c.name],[c.spreadNull,c.nullName]].forEach(([d,n])=>{ if(d>0.01) warn.push(`${n}: lnL differs by ${d.toFixed(3)} across starting ω values (several peaks); the highest is used.`); }); });
    return `<article class="job" data-job="${job.id}">
      <div class="job-h"><h3>${esc(job.name)}</h3><span class="st ${stCls}">${stTxt}</span><span class="meta">${fmtDate(job.created)} · ${done}/${job.runs.length} runs done</span><span class="sp"></span>
        ${s.branch?`<button type="button" data-act="viewbranch">Branch-model results</button>`:""}${s.bs?`<button type="button" data-act="viewbs">Branch-site results</button>`:""}${s.site?`<button type="button" data-act="viewsite">Site-model results</button>`:""}${s.clade?`<button type="button" data-act="viewclade">Clade-model results</button>`:""}${job.kind==="dating"&&job.runs.some(r=>r.role!=="mc_bv"&&r.status==="done")?`<button type="button" data-act="viewdating">Time-tree results</button>`:""}
        <button type="button" data-act="zip" ${done?"":"disabled"}>Results ZIP</button>
        ${job.runs.some(r=>["error","cancelled","interrupted"].includes(r.status))?`<button type="button" data-act="retry">Retry failed runs</button>`:""}
        ${job.runs.some(r=>r.status==="running"||r.status==="queued")?`<button type="button" class="danger" data-act="cancel">Stop</button>`:`<button type="button" class="danger" data-act="delete">Delete</button>`}</div>
      <div class="job-b">${res}${warn.map(w=>`<div class="note warn"><span class="dot"></span><span>${esc(w)}</span></div>`).join("")}
        <div class="scroll-x"><table class="runs"><thead><tr><th>Run</th><th>Status</th><th>Time</th><th>lnL</th><th>np</th><th style="text-align:left">Last output</th></tr></thead><tbody>
        ${job.runs.map(r=>{ const id=`${job.id}:${r.key}`; const live=LIVE.get(id); const isBest = (s.bs && s.bs.best===r && s.bs.alts.length>1) || (s.clade && Object.values(s.clade).some(c=>(c.best===r && c.alts.length>1) || (c.bnull===r && c.nulls.length>1)));
          const st = {queued:"Queued", running:"Running", done:"Done", error:"Error", cancelled:"Stopped", interrupted:"Stopped"}[r.status];
          return `<tr data-run="${id}" class="${RUN_OPEN===id?"open":""}"><td class="lab">${esc(r.label)}${isBest?' <span class="pill sig" style="font-size:10.5px;padding:0 6px">best</span>':""}</td><td><span class="st ${r.status}">${st}</span></td>
            <td data-el="${id}">${r.status==="running"?fmtDur(Date.now()-r.start):fmtDur(r.ms)}</td><td>${r.lnL!=null?r.lnL.toFixed(6):r.prog==="mcmctree"&&r.status==="done"?(r.usedata===3?"out.BV":"MCMC"):"–"}</td><td>${r.np??"–"}</td>
            <td class="lastlog" data-ll="${id}">${esc(live?live.last:(r.status==="error"?(r.error||""):""))}</td></tr>
            ${RUN_OPEN===id?`<tr class="open"><td colspan="6" style="text-align:left"><pre class="log" data-log="${id}">${esc(live?live.log.slice(-200).join("\n")+"\n"+live.partial:(r.logTail||""))}</pre>
              <div class="toolbar" style="margin-top:6px"><button type="button" data-act="ctl" data-run="${esc(r.key)}">Save ctl</button>${r.outputs?.mlc?`<button type="button" data-act="mlc" data-run="${esc(r.key)}">Save mlc</button>`:""}${r.outputs?.out?`<button type="button" data-act="out" data-run="${esc(r.key)}">Save out</button>`:""}</div></td></tr>`:""}`; }).join("")}
        </tbody></table></div></div></article>`;
  }).join("");
  updateBusy();
}
function renderRunLive(){
  for(const [id,live] of LIVE){ const ll=document.querySelector(`[data-ll="${CSS.escape(id)}"]`); if(ll) ll.textContent=live.last;
    const el=document.querySelector(`[data-el="${CSS.escape(id)}"]`); if(el) el.textContent=fmtDur(Date.now()-live.start);
    const lg=document.querySelector(`[data-log="${CSS.escape(id)}"]`); if(lg){ const atBottom = lg.scrollTop+lg.clientHeight>=lg.scrollHeight-8; lg.textContent=live.log.slice(-200).join("\n")+"\n"+live.partial; if(atBottom) lg.scrollTop=lg.scrollHeight; } }
}
setInterval(()=>{ if(LIVE.size) renderRunLive(); }, 1000);
function initRun(){
  const cores=navigator.hardwareConcurrency||2; const rec=Math.max(1, Math.min(cores-1, 6)); let def=rec;
  try{ const v=+localStorage.getItem("codeml-studio.par"); if(v>=1 && v<=Math.max(cores,2)) def=v; }catch(_){}
  $("rPar").innerHTML = Array.from({length:Math.max(cores,2)},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===def?"selected":""}>${n}${n===rec?" (recommended)":""}</option>`).join("");
  $("rPar").addEventListener("change",()=>{ try{ localStorage.setItem("codeml-studio.par", $("rPar").value); }catch(_){} startQueue(); if(P.plan) renderPlan(); });
  $("rClearDone").addEventListener("click",()=>{ const b=$("rClearDone");
    const done=[...JOBS.values()].filter(j=>!j.runs.some(r=>r.status==="running"||r.status==="queued"));
    if(!done.length){ toast("No finished runs to delete."); return; }
    if(b.dataset.confirm!=="1"){ b.dataset.confirm="1"; b.textContent=`Really delete ${done.length} job${done.length>1?"s":""}?`; setTimeout(()=>{ if(b.isConnected){ b.dataset.confirm=""; b.textContent="Delete finished runs"; } },4000); return; }
    b.dataset.confirm=""; b.textContent="Delete finished runs";
    done.forEach(j=>{ JOBS.delete(j.id); DB.del(j.id); }); renderRun(); renderHomeJobs(); refreshPickers(); toast(`Deleted ${done.length} job${done.length>1?"s":""} from run history.`); });
  $("rCancelAll").addEventListener("click",()=>{ for(const j of JOBS.values()) for(const r of j.runs) if(r.status==="queued"){ r.status="cancelled"; } for(const live of LIVE.values()) live.ctrl.cancel(); for(const j of JOBS.values()){ finishJobIfDone(j); DB.put(j); } renderRun(); });
  $("rJobs").addEventListener("click",e=>{
    if(e.target.closest("button[data-switch]")){ setProgram(MODE==="mcmctree"?"codeml":"mcmctree"); renderRun(); return; }
    const b=e.target.closest("button[data-act]"); const art=e.target.closest("[data-job]"); if(!art) return; const job=JOBS.get(art.dataset.job); if(!job) return;
    if(b){ const act=b.dataset.act;
      if(act==="viewbs") openInViewer(job,"bs");
      if(act==="viewsite") openInViewer(job,"site");
      if(act==="viewclade") openClade(job);
      if(act==="viewbranch") openBranch(job);
      if(act==="viewdating") window.dtOpen?.(job);
      if(act==="zip") saveJobZip(job);
      if(act==="cancel"){ job.runs.forEach(r=>{ if(r.status==="queued") r.status="cancelled"; }); for(const [id,live] of LIVE) if(id.startsWith(job.id+":")) live.ctrl.cancel(); finishJobIfDone(job); DB.put(job); renderRun(); }
      if(act==="retry"){ job.runs.forEach(r=>{ if(["error","cancelled","interrupted"].includes(r.status)){ r.status="queued"; delete r.error; } }); job.status="queued"; DB.put(job); renderRun(); startQueue(); }
      if(act==="delete"){ if(b.dataset.confirm!=="1"){ b.dataset.confirm="1"; b.textContent="Really delete"; setTimeout(()=>{ if(b.isConnected){ b.dataset.confirm=""; b.textContent="Delete"; } },3000); return; } JOBS.delete(job.id); DB.del(job.id); renderRun(); renderHomeJobs(); refreshPickers(); }
      if(act==="ctl"){ const r=job.runs.find(x=>x.key===b.dataset.run); if(r) saveFile(r.ctlName, r.ctl); }
      if(act==="out"){ const r=job.runs.find(x=>x.key===b.dataset.run); if(r?.outputs?.out) saveFile(`${job.name}_${r.key}_out.txt`, r.outputs.out); }
      if(act==="mlc"){ const r=job.runs.find(x=>x.key===b.dataset.run); if(r?.outputs?.mlc) saveFile(`${job.name}_${r.key}.mlc`, r.outputs.mlc); }
      return; }
    const tr=e.target.closest("tr[data-run]"); if(tr){ RUN_OPEN = RUN_OPEN===tr.dataset.run ? null : tr.dataset.run; renderRun(); }
  });
  // custom ctl
  let custom=null;
  $("cFiles").addEventListener("change",async e=>{
    const fs=[...e.target.files]; e.target.value=""; if(!fs.length) return;
    const files={}; let ctl=null; for(const f of fs){ const t=await f.text(); files[f.name]=t; if(/\.ctl$/i.test(f.name) || /^\s*seqfile\s*=/m.test(t)) ctl=f.name; }
    if(!ctl){ $("cInfo").textContent="No control file. Select a file such as codeml.ctl as well."; $("cRun").disabled=true; return; }
    const need=["seqfile","treefile"].map(k=>{ const m=files[ctl].match(new RegExp("^\\s*"+k+"\\s*=\\s*(\\S+)","m")); return m ? m[1].replace(/^.*[\\/]/,"") : null; }).filter(Boolean);
    const missing=need.filter(n=>!Object.keys(files).some(f=>f===n));
    custom={files, ctl, name:fileStem(ctl)};
    $("cInfo").textContent = missing.length ? `Missing: ${missing.join(", ")} — select them too.` : `${ctl} · ${Object.keys(files).length} files ready`;
    $("cRun").disabled = !!missing.length;
  });
  $("cRun").addEventListener("click",()=>{ if(!custom) return; const id=uid();
    const txt=custom.files[custom.ctl]; const model=+(txt.match(/^\s*model\s*=\s*(\d+)/m)||[])[1]||0; const ns=(txt.match(/^\s*NSsites\s*=\s*([\d ]+)/m)||[])[1]?.trim()||"0"; const fixw=+(txt.match(/^\s*fix_omega\s*=\s*(\d)/m)||[])[1]||0;
    const role = model===2 && ns==="2" ? (fixw?"bs_null":"bs_alt") : model===0 ? (ns==="8"&&fixw?"site_m8a":"site") : "custom";
    const files={...custom.files}; delete files[custom.ctl];
    const run={key:"custom", role, label:`${custom.ctl} (model = ${model}, NSsites = ${ns})`, ctlName:custom.ctl, ctl:txt, ns: ns.includes(" ")?null:+ns, omega0:+(txt.match(/^\s*omega\s*=\s*([\d.]+)/m)||[])[1]||null, status:"queued"};
    if(run.role==="site" && ns.includes(" ")) run.key="site_all";
    const job={id, name:custom.name, created:Date.now(), status:"queued", analyses:{bs:role.startsWith("bs"), site:role.startsWith("site")}, files, prot:null, settings:{}, runs:[run], custom:true};
    JOBS.set(id, job); DB.put(job); renderRun(); startQueue(); renderHomeJobs(); });
}
function saveJobZip(job){
  const g=safeName(job.name); const files=[];
  Object.entries(job.files).forEach(([n,d])=>files.push({name:`${g}/${n}`, data:d}));
  if(job.prot) files.push({name:`${g}/${g}_protein.fasta`, data:job.prot});
  job.runs.forEach(r=>{ files.push({name:`${g}/ctl/${r.ctlName}`, data:r.ctl}); if(r.outputs) Object.entries(r.outputs).forEach(([n,d])=>{ if(d!=null) files.push({name:`${g}/out/${r.key}/${n}`, data:d}); }); if(r.logTail) files.push({name:`${g}/out/${r.key}/log.txt`, data:r.logTail}); });
  const s=jobSummary(job); const lines=[`${job.name} — PAML AI Assistant results summary`, `Run: ${new Date(job.created).toLocaleString("en-US")}`, ""];
  job.runs.forEach(r=>lines.push(`${r.label}\t${r.status}\tlnL = ${r.lnL ?? "–"}\tnp = ${r.np ?? "–"}\t${fmtDur(r.ms)}`));
  if(s.bs && s.bs.p!=null) lines.push("", `Branch-site Test 2 (Model A vs null): 2ΔlnL = ${s.bs.stat.toFixed(4)}, p(χ²1) = ${fmtP(s.bs.p)} [manual recommends], p(50:50) = ${fmtP(s.bs.pmix)}, ω2 = ${fmtW(s.bs.w2)}`);
  if(s.site) Object.entries(s.site.lrts).forEach(([n,x])=>lines.push(`${n}: 2ΔlnL = ${x.stat.toFixed(4)}, df = ${x.df}, p = ${fmtP(x.p)}`));
  files.push({name:`${g}/summary.txt`, data:"\ufeff"+lines.join("\r\n")});
  saveFile(`${g}_results.zip`, makeZip(files));
}

/* ======================================================================
   3. VIEWERS (embedded originals)
   ====================================================================== */
const FRAMES = {
  bs:{el:"fBS", tpl:()=>TPL_BS, loaded:null, pick:"bsPick"},
  site:{el:"fSM", tpl:()=>TPL_SM, loaded:null, pick:"smPick"},
};
function ensureFrame(which){
  const F=FRAMES[which]; if(F.loaded) return F.loaded;
  const ifr=$(F.el);
  F.loaded = new Promise(res=>{ ifr.addEventListener("load",()=>{ try{ const doc=ifr.contentDocument; const fit=()=>{ ifr.style.height = Math.max(600, doc.documentElement.scrollHeight)+"px"; }; new ResizeObserver(fit).observe(doc.body); fit(); }catch(_){} res(ifr); }, {once:true}); });
  ifr.srcdoc = F.tpl();
  return F.loaded;
}
async function loadViewer(which, texts, srcs, note){
  location.hash = which==="bs" ? "#bs" : "#site";
  const ifr=await ensureFrame(which);
  for(let i=0;i<100 && !ifr.contentWindow.PAMLStudio;i++) await sleep(50);
  if(!ifr.contentWindow.PAMLStudio){ toast("Could not load the viewer."); return; }
  ifr.contentWindow.PAMLStudio.load(texts, srcs, note);
}
async function openInViewer(job, which){
  const pl=viewerPayload(job, which); if(!pl){ toast("No results to show yet."); return; }
  await loadViewer(which, pl.texts, pl.srcs, pl.note);
  $(FRAMES[which].pick).value=job.id;
}
const jobLabel = j => j.example ? `${j.name} · example (precomputed)` : `${j.name} · ${fmtDate(j.created)}`;
const jobWhen = j => j.example ? `Example · PAML tutorial data, precomputed with codeml ${j.engine||"4.10.9"}` : fmtDate(j.created);
// Precomputed example jobs (Mx genes from the PAML tutorial, run with native codeml 4.10.9 at build time).
// They live in memory only: they are not saved to the browser's job store and disappear on reload.
let EXJOBS=null;
async function loadExampleJob(kind){
  try{ if(!EXJOBS){ const el=document.getElementById("example-jobs");
      const bin=Uint8Array.from(atob(el.textContent.trim()),c=>c.charCodeAt(0));
      EXJOBS=JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text()); } }
  catch(e){ toast("The example results could not be read: "+e.message); return; }
  const src=EXJOBS[kind]; if(!src){ toast("No example results are bundled."); return; }
  const id="example-"+kind;
  if(!JOBS.has(id)){ const j=JSON.parse(JSON.stringify(src)); j.id=id; j.example=true; j.created=Date.now();
    j.prot=EXAMPLE.prot; j.protSrc="Example · Mx protein alignment (PAML tutorial, MAFFT)"; JOBS.set(id,j); }
  refreshPickers(); const sel=$(kind==="clade"?"clPick":"brPick"); sel.value=id;
  if(kind==="clade") renderClade(); else renderBranch();
  renderRun(); renderHomeJobs();
}
function exampleButtons(kind){
  const what = kind==="clade" ? "clade model C, primates $1" : "branch models, duck and chicken #1";
  return `<div class="ex-row"><button type="button" class="btn" data-exjob="${kind}">Show example results (Mx genes, ${what})</button>
    <button type="button" class="btn" data-exprep="${kind}">Set up this example on Prepare</button></div>`;
}
function setMarkSym(sym){
  P.markSym = sym==="$" ? "$" : "#"; P.markMode=P.markSym+P.markNum;
  $("pMarkMode").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed", x.dataset.v===P.markSym?"true":"false"));
}
function refreshPickers(){
  const jobs=[...JOBS.values()].sort((a,b)=>b.created-a.created);
  { const sel=$("clPick"); const cur=sel.value; const ok=jobs.filter(j=>jobSummary(j).clade);
    sel.innerHTML = `<option value="">${ok.length?"Choose…":"No clade-model runs"}</option>` + ok.map(j=>`<option value="${j.id}">${esc(jobLabel(j))}</option>`).join("");
    if(ok.some(j=>j.id===cur)) sel.value=cur; else if(ok.length) sel.value=ok[0].id;
    if(!$("v-clade").hidden) renderClade(); }
  { const sel=$("brPick"); const cur=sel.value; const ok=jobs.filter(j=>jobSummary(j).branch);
    sel.innerHTML = `<option value="">${ok.length?"Choose…":"No branch-model runs"}</option>` + ok.map(j=>`<option value="${j.id}">${esc(jobLabel(j))}</option>`).join("");
    if(ok.some(j=>j.id===cur)) sel.value=cur; else if(ok.length) sel.value=ok[0].id;
    if(!$("v-branch").hidden) renderBranch(); }
  window.dtRefresh?.();
  [["bs","bsPick"],["site","smPick"]].forEach(([w,id])=>{ const sel=$(id); const cur=sel.value;
    const ok=jobs.filter(j=>w==="bs" ? jobSummary(j).bs : jobSummary(j).site);
    sel.innerHTML = `<option value="">${ok.length?"Choose…":"No finished runs"}</option>` + ok.map(j=>`<option value="${j.id}">${esc(jobLabel(j))}</option>`).join("");
    if(ok.some(j=>j.id===cur)) sel.value=cur; });
}

/* ======================================================================
   3c. CLADE-MODEL RESULTS (native page)
   ====================================================================== */
/* ---------------- branch-model results ---------------- */
const BRV = { job:null, model:"two" };
function openBranch(job){ location.hash="#branch"; refreshPickers(); $("brPick").value=job.id; renderBranch(); }
const wColor = w => w==null||isNaN(w) ? "var(--bgb)" : w>1 ? "var(--fg)" : w>=0.5 ? "var(--lab4)" : "var(--lab2)";
function branchTreeSVG(T, bg=null){
  const tips=tipsOf(T); walk(T,(n,p)=>{ n.dx = p ? p.dx+1 : 0; }); const md=Math.max(...tips.map(t=>t.dx)); tips.forEach(t=>t.dx=md);
  let k=0; const setY=n=>{ if(!n.children.length){ n.yy=k++; return; } n.children.forEach(setY); n.yy=(n.children[0].yy+n.children[n.children.length-1].yy)/2; }; setY(T);
  const W=Math.max(560, Math.min(1000, ($("brBody").clientWidth||800)-60)), labW=Math.min(240, Math.max(...tips.map(t=>pretty(t.name).length))*7.2+16), rowH=Math.max(18,Math.min(26,460/tips.length)), H=14+tips.length*rowH+10;
  const sx=d=>12+d/md*(W-12-labW-10), sy=y=>14+y*rowH+rowH/2;
  const fw=w=>w==null?"":w>=100?w.toFixed(0):w>=10?w.toFixed(1):w.toFixed(3);
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tree with ω per branch"><style>.bw{stroke-width:3.2;fill:none;stroke-linecap:round}.bwl{font:10.5px var(--mono,monospace);fill:var(--muted)}</style>`;
  walk(T,(n,p)=>{
    if(n.children.length) s+=`<line class="br" x1="${sx(n.dx)}" x2="${sx(n.dx)}" y1="${sy(n.children[0].yy)}" y2="${sy(n.children[n.children.length-1].yy)}"/>`;
    if(p){ const x0=sx(p.dx), x1=sx(n.dx), y=sy(n.yy); s+=`<line class="bw" style="stroke:${wColor(n.w)}" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"><title>ω = ${fw(n.w)}</title></line>`;
      if(n.w!=null && (bg==null || Math.abs(n.w-bg)>Math.max(1e-4, 1e-4*bg))) s+=`<text class="bwl" x="${(x0+x1)/2}" y="${y-5}" text-anchor="middle" style="${n.w>1?"fill:var(--fg);font-weight:600":""}">${fw(n.w)}</text>`; }
    if(!n.children.length) s+=`<text class="tip" x="${sx(n.dx)+6}" y="${sy(n.yy)+4}">${esc(pretty(n.name))}</text>`;
  });
  return s+"</svg>";
}
function branchTSV(){
  const b=BRV.job && jobSummary(BRV.job).branch; if(!b) return "";
  const tr = BRV.model==="free" ? b.freeTrees : b.trees; if(!tr) return "";
  return ["branch_tips\tomega\tdN\tdS", ...tr.rows.map(r=>[r.tips.join(","), r.w??"", r.dN??"", r.dS??""].join("\t"))].join("\n")+"\n";
}
function renderBranch(){
  const box=$("brBody"); const job=JOBS.get($("brPick").value); BRV.job=job||null;
  if(!job){ box.innerHTML=`<div class="empty-big"><b>No branch-model runs yet</b>Pick “Branch models” on the Prepare tab, mark the foreground branch(es) #1 (and #2… for more ratios) on the tree, and run.${exampleButtons("branch")}</div>`; return; }
  const b=jobSummary(job).branch; if(!b){ box.innerHTML=`<div class="empty">This run has no finished branch-model results.</div>`; return; }
  if(BRV.model==="free" && !b.freeTrees) BRV.model="two"; if(BRV.model==="two" && !b.trees && b.freeTrees) BRV.model="free";
  const t=Object.fromEntries(b.tests.map(x=>[x.name,x]));
  const two=t["Two-ratio vs M0"], fx=t["ω₁ = 1 vs two-ratio"], fr=t["Free-ratio vs M0"];
  const card=(x,title)=> x ? `<div class="cl-card ${x.p<0.05?"sig":""}"><div class="eyebrow" style="text-transform:none;letter-spacing:.02em">${title}</div><div class="v">p = ${fmtP(x.p)}</div><div class="s">2ΔlnL = ${x.stat.toFixed(3)} · df = ${x.df}</div></div>` : "";
  const W=b.omegas;
  let verdict="";
  if(two){ const fg=W?W.slice(1):[]; verdict = two.p<0.05
      ? `<p><b>ω differs between the marked branches and the background</b> (p = ${fmtP(two.p)}): background ω₀ = ${fmtW(W?.[0])}${fg.map((w,i)=>`, ω${i+1} = ${fmtW(w)}`).join("")}.</p>`
      : `<p><b>No evidence</b> that ω on the marked branches differs from the background (p = ${fmtP(two.p)}).</p>`;
    if(fx && W){ const w1=W[1]; verdict += fx.p<0.05 && w1>1 ? `<p><b>ω₁ = ${fmtW(w1)} is significantly greater than 1</b> (p = ${fmtP(fx.p)}): positive selection on the foreground lineage, averaged over all codons.</p>`
        : fx.p<0.05 ? `<p>ω₁ = ${fmtW(w1)} is significantly below 1 (p = ${fmtP(fx.p)}): purifying selection on the foreground, possibly relaxed relative to the background.</p>`
        : `<p>ω₁ = ${fmtW(w1)} is not significantly different from 1 (p = ${fmtP(fx.p)})${w1>1?": the elevated ω may reflect relaxed constraint rather than positive selection":""}.</p>`; } }
  if(fr) verdict += `<p>Free-ratio vs M0: ${fr.p<0.05?"ω varies significantly among branches":"no significant variation of ω among branches"} (p = ${fmtP(fr.p)}, df = ${fr.df}). Per-branch ω of the free-ratio model are noisy; use them to look, not to test.</p>`;
  const models=[["two","Two-ratio", b.trees],["free","Free-ratio", b.freeTrees]].filter(m=>m[2]);
  const tr = BRV.model==="free" ? b.freeTrees : b.trees;
  const lnl=[["M0 (one ratio)",b.m0],[b.two?.label||"Two-ratio",b.two],["Two-ratio, ω₁ = 1",b.fix1],["Free-ratio",b.free]].filter(x=>x[1]);
  box.innerHTML = `<section class="panel"><div class="panel-h"><h2>${esc(job.name)}</h2><span class="sub">${esc(jobWhen(job))}</span></div>
      <div class="cl-cards">${card(two,"Two-ratio vs M0")}${card(fx,"ω₁ = 1 vs two-ratio")}${card(fr,"Free-ratio vs M0")}</div>
      <div style="margin-top:10px">${verdict}</div>
      <div class="scroll-x" style="margin-top:6px"><table><thead><tr><th style="text-align:left">Model</th><th>lnL</th><th>np</th>${W?W.map((_,i)=>`<th>ω${i}${i===0?" (background)":` (#${i})`}</th>`).join(""):""}</tr></thead><tbody>
        ${lnl.map(([n,r])=>`<tr><td class="lab" style="text-align:left">${esc(n)}</td><td>${r.lnL.toFixed(6)}</td><td>${r.np??"–"}</td>${W?W.map((w,i)=> r===b.two ? `<td class="${w>1?"sigc":""}">${fmtW(w)}</td>` : r===b.fix1 ? `<td>${i===W.length-1?"1 (fixed)":"–"}</td>` : r===b.m0 && i===0 ? `<td colspan="${W.length}" style="text-align:left">one ω for all branches: ${fmtW(branchOmega0(r))}</td>` : r===b.m0 ? "" : `<td>–</td>`).join(""):""}</tr>`).join("")}
      </tbody></table></div>
      <p class="hint" style="margin-top:6px">p-values use χ² with df = difference in the number of parameters. Branch models average ω over all codons, so selection confined to a few sites is easily missed; branch-site model A tests for that.</p>
    </section>
    ${tr?`<section class="panel" style="margin-top:18px"><div class="panel-h"><h2>ω on each branch</h2><div class="figure-tools">${models.length>1?`<div class="seg">${models.map(([k,l])=>`<button type="button" data-br="model" data-v="${k}" aria-pressed="${k===BRV.model}">${l}</button>`).join("")}</div>`:""}<button type="button" data-br="svg">Save SVG</button><button type="button" data-br="tsv">Save TSV</button></div></div>
      <div id="brTree" class="mc-tree">${branchTreeSVG(tr.tree, BRV.model==="two" && W ? W[0] : null)}</div>
      <p class="hint">${BRV.model==="two"&&W?`Labels mark branches whose ω differs from the background (ω₀ = ${fmtW(W[0])}). `:""}<span class="cl-sw" style="background:var(--lab2)"></span>ω &lt; 0.5 <span class="cl-sw" style="background:var(--lab4);margin-left:10px"></span>0.5 ≤ ω ≤ 1 <span class="cl-sw" style="background:var(--fg);margin-left:10px"></span>ω &gt; 1 · ω on each branch from codeml’s “w ratios as node labels” (999 means dS ≈ 0, so ω is undefined); the TSV adds dN and dS per branch.</p></section>`:""}`;
}
function branchOmega0(r){ const m=String(r?.outputs?.mlc||"").match(/omega \(dN\/dS\)\s*=\s*([\d.]+)/); return m?+m[1]:null; }
function svgFile(svg){ const c=svg.cloneNode(true); c.setAttribute("xmlns","http://www.w3.org/2000/svg"); const st=document.createElementNS("http://www.w3.org/2000/svg","style");
  st.textContent=".br{stroke:#566b84;stroke-width:1.6;fill:none}.tip{font:italic 12.5px Helvetica,Arial,sans-serif;fill:#15202b}.bw{stroke-width:3.2;fill:none;stroke-linecap:round}.bwl{font:10.5px Menlo,monospace;fill:#5a6674}";
  c.insertBefore(st,c.firstChild); let x=new XMLSerializer().serializeToString(c);
  const css=getComputedStyle(document.documentElement); x=x.replace(/var\(--([a-z0-9-]+)\)/g,(m,v)=>css.getPropertyValue("--"+v).trim()||m);
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+x; }
const CL = { job:null, model:"C", minPP:0.5 };
const CL_COL = k => k===0 ? "var(--bgb)" : k===1 ? "var(--fg)" : `var(--lab${Math.min(k,5)})`;
function openClade(job){ location.hash="#clade"; refreshPickers(); $("clPick").value=job.id; renderClade(); }
function cladeTree(job){
  const t=job.files[`${job.name}_clade.tree`]; if(!t) return null;
  try{ const T=parseNewick(treeLine(t)); setParents(T); branchLabels(T); return T; }catch(_){ return null; }
}
function cladeTreeSVG(T){
  const tips=tipsOf(T); walk(T,(n,p)=>{ n.dx = p ? p.dx+1 : 0; }); const md=Math.max(...tips.map(t=>t.dx)); tips.forEach(t=>t.dx=md);
  let k=0; const setY=n=>{ if(!n.children.length){ n.yy=k++; return; } n.children.forEach(setY); n.yy=(n.children[0].yy+n.children[n.children.length-1].yy)/2; }; setY(T);
  const W=560, labW=Math.min(240, Math.max(...tips.map(t=>pretty(t.name).length))*7.2+16), rowH=Math.max(16,Math.min(24,420/tips.length)), H=12+tips.length*rowH+8;
  const sx=d=>12+d/md*(W-12-labW-10), sy=y=>12+y*rowH+rowH/2; const lc=k=>k>0?` l${Math.min(k,5)}`:"";
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tree with branch types">`;
  walk(T,(n,p)=>{
    if(n.children.length){ const l0=n.children[0].lab; const same=l0>0 && n.children.every(c=>c.lab===l0 && c.inh===l0); s+=`<line class="br${same?lc(l0):""}" x1="${sx(n.dx)}" x2="${sx(n.dx)}" y1="${sy(n.children[0].yy)}" y2="${sy(n.children[n.children.length-1].yy)}"/>`; }
    if(p){ const x0=sx(p.dx), x1=sx(n.dx), y=sy(n.yy); s+=`<line class="br${lc(n.lab)}" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>`;
      if(n.mark) s+=`<text class="mk${lc(labNum(n.mark))}" x="${(x0+x1)/2}" y="${y-4}" text-anchor="middle">${esc(n.mark)}</text>`; }
    if(!n.children.length) s+=`<text class="tip${lc(n.lab)}" x="${sx(n.dx)+6}" y="${sy(n.yy)+4}">${esc(pretty(n.name))}</text>`;
  });
  return s+"</svg>";
}
// the mark(s) used in the tree for branch type i, e.g. "$1" or "#1 / $1"
function cladeMarkOf(T,i){ const m=new Set(); if(T) walk(T,(n,p)=>{ if(p && n.mark && labNum(n.mark)===i) m.add(n.mark); }); return m.size?[...m].join(" / "):"#"+i; }
function cladeRows(job, T){
  // amino acids of every sequence (translated codon alignment), grouped by the branch type of its terminal branch
  const phy=job.files[`${job.name}.phy`]; if(!phy || !T) return null;
  try{ const a=parseAlignment(phy); const aa=a.seqs.map(s=>translateCodons(s, job.settings?.icode||0)); const lab=new Map(tipsOf(T).map(t=>[t.name, t.lab||0]));
    const groups=new Map(); a.names.forEach((n,i)=>{ const k=lab.get(n)??0; if(!groups.has(k)) groups.set(k,[]); groups.get(k).push(i); });
    return {aa, names:a.names, groups:[...groups.entries()].sort((x,y)=>x[0]-y[0])}; }catch(_){ return null; }
}
function cladeTSV(){
  const s=CL.job && jobSummary(CL.job).clade?.[CL.model]; if(!s) return "";
  const R=cladeRows(CL.job, cladeTree(CL.job)); const K=s.beb[0]?.pp.length||3;
  const head=["site","aa_ref",...Array.from({length:K},(_,i)=>`P_class${i}`),"best_class",...(R?R.groups.map(([k])=>`residues_type${k}`):[])];
  return [head.join("\t"), ...s.beb.map(b=>[b.site,b.aa,...b.pp,b.cls-1,...(R?R.groups.map(([,ix])=>ix.map(i=>R.aa[i][b.site-1]||"-").join("")):[])].join("\t"))].join("\n")+"\n";
}
function renderClade(){
  const box=$("clBody"); const job=JOBS.get($("clPick").value); CL.job=job||null;
  if(!job){ box.innerHTML=`<div class="empty-big"><b>No clade-model runs yet</b>Pick “Clade models” on the Prepare tab, mark one or more clades ($1, $2…) on the tree, and run.${exampleButtons("clade")}</div>`; return; }
  const S=jobSummary(job).clade||{}; const keys=Object.keys(S); if(!keys.includes(CL.model)) CL.model=keys[0];
  const T=cladeTree(job); const R=cladeRows(job,T);
  const cards=keys.map(k=>{ const c=S[k];
    if(c.p==null) return `<div class="cl-card"><div class="eyebrow">${c.name} vs ${c.nullName}</div><div class="s">${!c.best?`${c.name} has not finished.`:`${c.nullName} has not finished.`}</div></div>`;
    return `<div class="cl-card ${c.p<0.05?"sig":""}"><div class="eyebrow">${c.name} vs ${c.nullName}</div><div class="v">p = ${fmtP(c.p)}</div>
      <div class="s">2ΔlnL = ${c.stat.toFixed(3)} · df = ${c.df} · lnL ${c.best.lnL.toFixed(3)} vs ${c.bnull.lnL.toFixed(3)}</div></div>`; }).join("");
  const c=S[CL.model]; let verdict="", table="", sites="";
  if(c && c.classes){
    const K=c.classes.prop.length, last=K-1, w2=c.classes.types.map(w=>w[last]);
    const sig=c.p!=null && c.p<0.05, pos=w2.map((w,i)=>[w,i]).filter(([w])=>w>1);
    verdict = c.p==null ? "" : sig
      ? `<p><b>Selective pressure differs among the branch types</b> for the divergent site class (${(c.classes.prop[last]*100).toFixed(1)}% of sites): ω = ${w2.map((w,i)=>`${fmtW(w)} in type ${i}`).join(", ")}.${pos.length?` ω > 1 in ${pos.map(([,i])=>"type "+i).join(" and ")} suggests positive selection there, but the clade-model test itself does not test ω > 1.`:""}</p>`
      : `<p><b>No evidence</b> that selective pressure differs among the marked clades (p = ${fmtP(c.p)}).</p>`;
    const clsName=i=> CL.model==="C" ? ["0 · conserved (0 < ω₀ < 1)","1 · neutral (ω₁ = 1)","2 · divergent"][i]||String(i) : (i===last?`${i} · divergent`:String(i));
    table=`<div class="scroll-x"><table><thead><tr><th style="text-align:left">Site class</th><th>Proportion</th>${c.classes.types.map((_,i)=>`<th><span class="cl-sw" style="background:${CL_COL(i)}"></span>ω · type ${i}${i===0?" (unmarked)":` (${cladeMarkOf(T,i)})`}</th>`).join("")}</tr></thead><tbody>
      ${c.classes.prop.map((p,j)=>`<tr><td class="lab" style="text-align:left">${clsName(j)}</td><td>${(p*100).toFixed(1)}%</td>${c.classes.types.map(w=>`<td class="${j===last && w[j]>1?"sigc":""}">${fmtW(w[j])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    const list=c.beb.filter(b=>CL.minPP===0 || b.pp[last]>=CL.minPP).sort((a,b)=>b.pp[last]-a.pp[last]);
    const n95=c.beb.filter(b=>b.pp[last]>=0.95).length;
    sites = !c.beb.length ? `<div class="empty">No BEB output was found for this run (rst file).</div>` : `
      <div class="toolbar" style="margin-bottom:8px"><span class="muted" style="font-size:12.5px">Posterior probability of the divergent class (class ${last}); ${n95} site${n95===1?"":"s"} with P ≥ 0.95.${c.p!=null && c.p>=0.05?" Interpret sites only when the test is significant.":""}</span><span class="sp"></span>
        <label class="muted" style="font-size:12.5px">Show <select id="clPP"><option value="0.5" ${CL.minPP===0.5?"selected":""}>P ≥ 0.50</option><option value="0.95" ${CL.minPP===0.95?"selected":""}>P ≥ 0.95</option><option value="0.99" ${CL.minPP===0.99?"selected":""}>P ≥ 0.99</option><option value="0" ${CL.minPP===0?"selected":""}>all sites</option></select></label>
        <button type="button" data-cl="tsv">Save TSV</button></div>
      <div class="scroll-x"><table><thead><tr><th>Site</th><th>aa (ref)</th>${c.beb[0].pp.map((_,i)=>`<th>P(class ${i})</th>`).join("")}${R?R.groups.map(([k])=>`<th style="text-align:left"><span class="cl-sw" style="background:${CL_COL(k)}"></span>type ${k}</th>`).join(""):""}</tr></thead><tbody>
      ${list.length?list.map(b=>`<tr><td>${b.site}</td><td>${esc(b.aa)}</td>${b.pp.map((p,i)=>`<td class="${i===last&&p>=0.95?"sigc":""}">${p.toFixed(3)}</td>`).join("")}${R?R.groups.map(([,ix])=>`<td class="res">${esc(ix.map(i=>R.aa[i][b.site-1]||"-").join(""))}</td>`).join(""):""}</tr>`).join(""):`<tr><td colspan="9" class="muted">No sites at this threshold.</td></tr>`}
      </tbody></table></div>
      <p class="hint" style="margin-top:6px">Site numbers refer to the codon alignment given to codeml; amino acids of the first sequence are shown as the reference. Residue columns list every sequence of each branch type at that site.</p>`;
  }
  const warn=[]; keys.forEach(k=>{ const x=S[k]; if(x.raw!=null && x.raw<-1e-4) warn.push(`${x.name}: its lnL is below ${x.nullName} — a local optimum. Add starting ω values and rerun.`);
    if(x.spread>0.01) warn.push(`${x.name}: lnL differs by ${x.spread.toFixed(3)} across starting ω (several likelihood peaks are common for clade models); the highest is used.`);
    if(x.spreadNull>0.01) warn.push(`${x.nullName}: lnL differs by ${x.spreadNull.toFixed(3)} across starting ω; the highest is used.`); });
  box.innerHTML = `<section class="panel"><div class="panel-h"><h2>${esc(job.name)}</h2><span class="sub">${esc(jobWhen(job))} · ${job.cladeTypes?`${job.cladeTypes+1} branch types`:""}</span></div>
      <div class="cl-cards">${cards}</div>
      ${warn.map(w=>`<div class="note warn" style="margin-top:8px"><span class="dot"></span><span>${esc(w)}</span></div>`).join("")}
    </section>
    <div class="grid2" style="margin-top:18px">
      <section class="panel"><div class="panel-h"><h2>ω by site class and branch type</h2>${keys.length>1?`<div class="seg">${keys.map(k=>`<button type="button" data-cl="model" data-v="${k}" aria-pressed="${k===CL.model}">Model ${k}</button>`).join("")}</div>`:""}</div>
        ${c?.classes?verdict+table:`<div class="empty">${c?.best?"Could not read the site-class table.":"Waiting for the runs to finish."}</div>`}
        <p class="hint" style="margin-top:8px">Clade model C: classes 0 and 1 are shared by all branches (0 < ω₀ < 1, ω₁ = 1); class 2 has its own ω in each branch type. Null M2a_rel uses one ω₂ for all branches (Weadick & Chang 2012). df = number of marked branch types.</p></section>
      <section class="panel cl-tree"><div class="panel-h"><h2>Branch types</h2><span class="sub">${R?R.groups.map(([k,ix])=>`<span class="cl-sw" style="background:${CL_COL(k)}"></span>type ${k}: ${ix.length}`).join(" · "):""}</span></div>${T?cladeTreeSVG(T):`<div class="empty">Tree not found.</div>`}</section>
    </div>
    <section class="panel" style="margin-top:18px"><div class="panel-h"><h2>Sites in the divergent class (BEB)</h2><span class="sub">${c?c.name:""}</span></div>${c?.classes?sites:""}</section>`;
}

/* ======================================================================
   4. MULTI-GENE SUMMARY
   ====================================================================== */
const SUM = {files:[], names:{}};
function sumKey(x){ const h=x.hdr||{}; return [h.seqfile||"", h.ls||"", h.ns||"", x.kind.startsWith("bs") ? (h.numTree||"") : ""].join("|"); }
function cleanGeneName(fname){ return fileStem(fname).replace(/[_.\-]?(alt|null|h0|h1|fix|mlc|out|branchsite|branch_site|bs|site|sites|m0|m8a|nsites.*|model.?a|ma|results?)$/ig,"").replace(/[_.\-]?(alt|null|h0|h1|fix|branchsite|bs)$/ig,"") || fileStem(fname); }
function sumEntries(){
  const out=[];
  SUM.files.forEach(f=>{ const c=classifyMlc(f.text); if(c) out.push({...c, text:f.text, src:f.name, from:"file", gene:cleanGeneName(f.name)}); });
  if($("sJobs").checked) for(const job of JOBS.values()){
    job.runs.forEach(r=>{ if(r.status!=="done" || String(r.role||"").startsWith("cl_")) return; const c=classifyMlc(r.outputs.mlc); if(!c) return;
      if(c.kind==="site"){ if(r.role==="site_m8a") c.blocks.forEach(b=>{ b.num=8; b.key="8a"; b.fixed=true; }); else if(r.ns!=null && c.blocks.length===1){ c.blocks[0].num=r.ns; c.blocks[0].key=String(r.ns); c.blocks[0].fixed=true; } }
      out.push({...c, text:r.outputs.mlc, src:`${job.name} · ${r.label}`, from:"job", job:job.id, gene:job.name, omega0:r.omega0, fgText:jobForeground(job)}); });
  }
  return out;
}
function jobForeground(job){
  const tr=Object.entries(job.files||{}).find(([n])=>/_fg\.tree$/.test(n))?.[1]; if(!tr) return "";
  try{ const T=parseNewick(treeLine(tr)); const out=[]; walk(T,(n,p)=>{ if(p && /^[#$]1$/.test(n.mark||"")){ const tips=tipsOf(n).map(t=>t.name); out.push(tips.length===1 ? tips[0] : `${n.mark==="$1"?"clade":"branch"}(${tips.slice(0,2).join(", ")}${tips.length>2?` +${tips.length-2}`:""})`); } }); return out.join("; "); }catch(_){ return ""; }
}
function renderSummary(){
  const E=sumEntries(); const notes=[];
  $("sList").innerHTML = SUM.files.map((f,i)=>{ const c=classifyMlc(f.text); const k=c?({bs_alt:"H1",bs_null:"H0",site:"site"})[c.kind]:"?"; return `<div><span class="k">${k}</span><span>${esc(f.name)}</span>${c?"":`<span style="color:var(--bad)">not recognized as mlc</span>`}</div>`; }).join("") || `<div class="muted">No files added${$("sJobs").checked&&JOBS.size?" · using run history only":""}.</div>`;
  // ----- branch-site groups
  const groups=new Map();
  E.filter(e=>e.kind.startsWith("bs")).forEach(e=>{ const k=(e.from==="job"?"job:"+e.job+"|":"")+sumKey(e); if(!groups.has(k)) groups.set(k,{alts:[],nul:[],gene:e.gene,hdr:e.hdr,key:k,job:e.job,fgText:e.fgText}); const g=groups.get(k); (e.kind==="bs_alt"?g.alts:g.nul).push(e); if(e.from==="file" && g.gene!==e.gene && e.kind==="bs_alt") g.gene=e.gene; });
  const bsRows=[...groups.values()].map(g=>{
    const alt=g.alts.reduce((a,b)=>!a||b.lnL>a.lnL?b:a,null), nul=g.nul.reduce((a,b)=>!a||b.lnL>a.lnL?b:a,null);
    const row={key:g.key, gene:SUM.names[g.key]||g.gene, fg:foregroundNames(g.hdr)||g.fgText||"", alt, nul, nAlt:g.alts.length, job:g.job, warn:[]};
    if(alt&&nul){ row.raw=2*(alt.lnL-nul.lnL); row.stat=Math.max(0,row.raw); row.p=chi2sf(row.stat,1); row.pmix=row.p/2; if(row.raw<-1e-4) row.warn.push("H1 lnL < H0"); }
    if(!alt) row.warn.push("no alternative"); if(!nul) row.warn.push("no null");
    if(alt){ row.w2=alt.classes.fg[2]; row.p2=alt.classes.prop[2]+alt.classes.prop[3]; row.n95=alt.beb.filter(s=>s.pp>=0.95).length; row.sites95=alt.beb.filter(s=>s.pp>=0.95).map(s=>s.aa+s.site).join(" "); if(row.w2>=100) row.warn.push("ω₂ unstable"); }
    if(g.alts.length>1){ const sp=Math.max(...g.alts.map(a=>a.lnL))-Math.min(...g.alts.map(a=>a.lnL)); if(sp>0.01) row.warn.push(`lnL differs by ${sp.toFixed(3)} between runs`); }
    return row; });
  const qs=bh(bsRows.map(r=>r.p)); bsRows.forEach((r,i)=>r.q=qs[i]);
  bsRows.sort((a,b)=>(a.p??2)-(b.p??2));
  SUM.bsRows=bsRows;
  $("sBSsub").textContent = bsRows.length ? `${bsRows.length} tests · p < 0.05: ${bsRows.filter(r=>r.p<0.05).length} · q < 0.05: ${bsRows.filter(r=>r.q<0.05).length}` : "";
  $("sBS").innerHTML = bsRows.length ? `<table class="sumtbl"><thead><tr><th>Gene</th><th style="text-align:left">foreground</th><th>lnL H1</th><th>lnL H0</th><th>2ΔlnL</th><th>p</th><th>q (BH)</th><th>ω₂</th><th>2a+2b</th><th>BEB ≥ 0.95</th><th style="text-align:left">Sites</th><th></th></tr></thead><tbody>${
    bsRows.map(r=>`<tr><td class="gene lab"><input type="text" value="${esc(r.gene)}" data-key="${esc(r.key)}" aria-label="Gene name"></td><td class="fgn">${r.fg?esc(r.fg):`<span class="muted" title="mlc files do not record the #1 mark">–</span>`}</td><td>${r.alt?r.alt.lnL.toFixed(3):"–"}${r.nAlt>1?`<span class="muted"> (${r.nAlt})</span>`:""}</td><td>${r.nul?r.nul.lnL.toFixed(3):"–"}</td><td>${r.stat!=null?r.stat.toFixed(3):"–"}</td>
      <td class="${r.p<0.05?"sigc":""}">${fmtP(r.p)}</td><td class="${r.q<0.05?"sigc":""}">${fmtP(r.q)}</td><td>${fmtW(r.w2)}</td><td>${r.p2!=null?(r.p2*100).toFixed(1)+"%":"–"}</td><td>${r.n95??"–"}</td><td class="lab" style="text-align:left;font-family:var(--mono);font-size:11px;white-space:normal;min-width:120px">${esc(r.sites95||"")}</td>
      <td>${r.job?`<button type="button" data-open="bs" data-job="${r.job}">View</button>`:r.alt?`<button type="button" data-openfile="bs" data-key="${esc(r.key)}">View</button>`:""}</td></tr>`).join("") }</tbody></table>` : `<div class="empty">No branch-site mlc files.</div>`;
  // ----- site models
  const sg=new Map();
  E.filter(e=>e.kind==="site").forEach(e=>{ const k=(e.from==="job"?"job:"+e.job+"|":"")+sumKey(e); if(!sg.has(k)) sg.set(k,{models:{},gene:e.gene,key:k,job:e.job,srcs:[]}); const g=sg.get(k); g.srcs.push(e); e.blocks.forEach(b=>{ if(!g.models[b.key]||b.lnL>g.models[b.key].lnL) g.models[b.key]=b; }); });
  sg.forEach(g=>{ const e=g.srcs.flatMap(x=>x.blocks.filter(b=>b.num===8 && !b.fixed).map(b=>({b,solo:x.blocks.length===1})));
    // recompute the merged model table with M8/M8a told apart by np (M8a has one parameter fewer)
    if(e.length>=2){ const lo=Math.min(...e.map(x=>x.b.np)), hi=Math.max(...e.map(x=>x.b.np)); if(lo<hi) e.forEach(x=>{ x.b.key = x.b.np===lo ? "8a" : "8"; }); }
    else if(e.length===1 && e[0].b.w1 && e[0].solo) e[0].b.key="8a";   // a file holding only an M8 block with ω = 1 is an M8a run
    g.models={}; g.srcs.forEach(x=>x.blocks.forEach(b=>{ if(!g.models[b.key]||b.lnL>g.models[b.key].lnL) g.models[b.key]=b; })); });
  const smRows=[...sg.values()].map(g=>{ const L=siteLRTs(g.models); const m8=g.models["8"]; const m2=g.models["2"];
    const main=g.srcs.filter(x=>x.blocks.some(b=>b.key!=="8a")).sort((a,b)=>b.blocks.length-a.blocks.length);
    const extra=g.srcs.filter(x=>!main.slice(0,1).includes(x));
    return {key:g.key, gene:SUM.names[g.key]||g.gene, job:g.job, models:g.models, open: main[0] ? {texts:{mlc:main[0].text, ...(extra[0]?{mlc2:extra[0].text}:{})}, srcs:{mlc:main[0].src, ...(extra[0]?{mlc2:extra[0].src}:{})}} : null, L, w8:m8?.m8?.w, p8:m8?.m8?.p1, n95:m8?m8.beb.filter(s=>s.pp>=0.95).length:null, sites95:m8?m8.beb.filter(s=>s.pp>=0.95).map(s=>s.aa+s.site).join(" "):"", m0:g.models["0"]?.omega}; });
  ["M1a–M2a","M7–M8","M8a–M8"].forEach(t=>{ const q=bh(smRows.map(r=>r.L[t]?.p)); smRows.forEach((r,i)=>{ if(r.L[t]) r.L[t].q=q[i]; }); });
  smRows.sort((a,b)=>(a.L["M7–M8"]?.p??2)-(b.L["M7–M8"]?.p??2));
  SUM.smRows=smRows;
  const cell=x=>x?`<td class="${x.p<0.05?"sigc":""}">${fmtP(x.p)}</td><td class="${x.q<0.05?"sigc":""}">${fmtP(x.q)}</td>`:`<td>–</td><td>–</td>`;
  $("sSMsub").textContent = smRows.length ? `${smRows.length} gene${smRows.length>1?"s":""}` : "";
  $("sSM").innerHTML = smRows.length ? `<table class="sumtbl"><thead><tr><th>Gene</th><th>Models</th><th>M0 ω</th><th>M1a–M2a p</th><th>q</th><th>M7–M8 p</th><th>q</th><th>M8a–M8 p</th><th>q</th><th>M8 ω</th><th>M8 p₁</th><th>BEB ≥ 0.95</th><th style="text-align:left">Sites (M8)</th><th></th></tr></thead><tbody>${
    smRows.map(r=>`<tr><td class="gene lab"><input type="text" value="${esc(r.gene)}" data-key="${esc(r.key)}" aria-label="Gene name"></td><td class="lab" style="font-family:var(--mono);font-size:11px">${Object.keys(r.models).map(k=>MLAB[k]||k).join(" ")}</td><td>${fmtW(r.m0)}</td>${cell(r.L["M1a–M2a"])}${cell(r.L["M7–M8"])}${cell(r.L["M8a–M8"])}<td>${fmtW(r.w8)}</td><td>${r.p8!=null?(r.p8*100).toFixed(2)+"%":"–"}</td><td>${r.n95??"–"}</td><td class="lab" style="text-align:left;font-family:var(--mono);font-size:11px;white-space:normal;min-width:120px">${esc(r.sites95)}</td><td>${r.job?`<button type="button" data-open="site" data-job="${r.job}">View</button>`:r.open?`<button type="button" data-openfile="site" data-key="${esc(r.key)}">View</button>`:""}</td></tr>`).join("") }</tbody></table>` : `<div class="empty">No site-model mlc files.</div>`;
  const unk=SUM.files.filter(f=>!classifyMlc(f.text)).length; if(unk) notes.push(["warn",`${unk} files not recognized as mlc were skipped.`]);
  $("sNotes").innerHTML = notes.map(([k,t])=>`<div class="note ${k}"><span class="dot"></span><span>${esc(t)}</span></div>`).join("");
}
function summaryTSV(){
  const L=[]; L.push(["test","gene","foreground","lnL_H1","lnL_H0","n_H1_runs","2dlnL","p_chi2_1","p_50_50","q_BH","omega2","prop_2a2b","BEB_ge095","BEB_sites","warnings"].join("\t"));
  (SUM.bsRows||[]).forEach(r=>L.push(["branch-site",r.gene,r.fg,r.alt?.lnL??"",r.nul?.lnL??"",r.nAlt,r.stat??"",r.p??"",r.pmix??"",r.q??"",r.w2??"",r.p2??"",r.n95??"",r.sites95||"",r.warn.join("; ")].join("\t")));
  L.push(""); L.push(["test","gene","models","M0_omega","M1a_M2a_p","M1a_M2a_q","M7_M8_p","M7_M8_q","M8a_M8_p","M8a_M8_q","M8_omega","M8_p1","BEB_ge095","BEB_sites"].join("\t"));
  (SUM.smRows||[]).forEach(r=>L.push(["site",r.gene,Object.keys(r.models).map(k=>MLAB[k]||k).join(" "),r.m0??"",r.L["M1a–M2a"]?.p??"",r.L["M1a–M2a"]?.q??"",r.L["M7–M8"]?.p??"",r.L["M7–M8"]?.q??"",r.L["M8a–M8"]?.p??"",r.L["M8a–M8"]?.q??"",r.w8??"",r.p8??"",r.n95??"",r.sites95].join("\t")));
  return L.join("\n");
}
function initSummary(){
  const drop=$("sDrop");
  ["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); if(ev==="dragleave" && drop.contains(e.relatedTarget)) return; drop.classList.remove("over"); }));
  const take=async fs=>{ for(const f of fs){ const t=await f.text(); if(!SUM.files.some(x=>x.name===f.name&&x.text===t)) SUM.files.push({name:f.name,text:t}); } renderSummary(); };
  drop.addEventListener("drop",e=>{ const fs=[...(e.dataTransfer?.files||[])]; if(fs.length) take(fs); });
  $("sFiles").addEventListener("change",e=>{ take([...e.target.files]); e.target.value=""; });
  $("sJobs").addEventListener("change",renderSummary);
  $("sClear").addEventListener("click",()=>{ SUM.files=[]; renderSummary(); });
  $("sCopy").addEventListener("click",e=>copyText(summaryTSV(), e.currentTarget));
  $("sSave").addEventListener("click",()=>saveFile(`paml_summary_${new Date().toISOString().slice(0,10)}.tsv`, "\ufeff"+summaryTSV(), "text/tab-separated-values;charset=utf-8"));
  ["sBS","sSM"].forEach(id=>{ $(id).addEventListener("change",e=>{ const inp=e.target.closest("input[data-key]"); if(!inp) return; SUM.names[inp.dataset.key]=inp.value.trim()||undefined; renderSummary(); });
    $(id).addEventListener("click",async e=>{ const b=e.target.closest("button"); if(!b) return;
      if(b.dataset.open && b.dataset.job){ const j=JOBS.get(b.dataset.job); if(j) openInViewer(j, b.dataset.open); }
      if(b.dataset.openfile==="bs"){ const r=SUM.bsRows.find(x=>x.key===b.dataset.key); if(!r?.alt) return;
        const texts={alt:r.alt.text}, srcs={alt:r.alt.src}; if(r.nul){ texts.nul=r.nul.text; srcs.nul=r.nul.src; }
        loadViewer("bs", texts, srcs, `Loaded “${r.gene}” from the multi-gene summary. Add the protein alignment to see the sites on the alignment.`); }
      if(b.dataset.openfile==="site"){ const r=SUM.smRows.find(x=>x.key===b.dataset.key); if(!r?.open) return;
        loadViewer("site", r.open.texts, r.open.srcs, `Loaded “${r.gene}” from the multi-gene summary. Add the protein alignment to see the sites on the alignment.`); }
    }); });
}

/* ======================================================================
   HOME & routing
   ====================================================================== */
function renderHomeJobs(){
  const box=$("homeJobs"); const jobs=[...JOBS.values()].sort((a,b)=>b.created-a.created).slice(0,12);
  if(!jobs.length){ box.innerHTML=`<div class="empty">No runs yet. ${DB.ok?"":"(Browser storage is unavailable here, so history is lost when the tab closes.)"}</div>`; return; }
  box.innerHTML = `<div class="scroll-x"><table><thead><tr><th>Gene</th><th>Analyses</th><th>Status</th><th>Run</th><th>branch-site p</th><th>M7–M8 p</th><th></th></tr></thead><tbody>${jobs.map(j=>{ const s=jobSummary(j);
    const st={queued:"Queued",running:"Running",done:"Done",partial:"Partly failed",error:"Failed",interrupted:"Stopped"}[j.status]||j.status;
    return `<tr><td class="lab"><b>${esc(j.name)}</b> <span class="muted" style="font-size:12px">${fmtDate(j.created)}</span></td><td class="lab">${[j.analyses?.branch?"branch":"", j.analyses?.bs?"branch-site":"", j.analyses?.site?"site":"", j.analyses?.clade?"clade":"", j.analyses?.dating?"MCMCtree":""].filter(Boolean).join(" · ")||"own ctl"}</td><td><span class="st ${j.status==="partial"?"error":j.status}">${st}</span></td><td>${j.runs.filter(r=>r.status==="done").length}/${j.runs.length}</td>
      <td class="${s.bs?.p<0.05?"sigc":""}" style="${s.bs?.p<0.05?"color:var(--fg);font-weight:600":""}">${fmtP(s.bs?.p)}</td><td style="${s.site?.lrts?.["M7–M8"]?.p<0.05?"color:var(--fg);font-weight:600":""}">${fmtP(s.site?.lrts?.["M7–M8"]?.p)}</td>
      <td>${s.branch?`<button type="button" data-hv="branch" data-job="${j.id}">branch</button> `:""}${s.bs?`<button type="button" data-hv="bs" data-job="${j.id}">branch-site</button> `:""}${s.site?`<button type="button" data-hv="site" data-job="${j.id}">site</button> `:""}${s.clade?`<button type="button" data-hv="clade" data-job="${j.id}">clade</button> `:""}${j.kind==="dating"&&j.runs.some(r=>r.role!=="mc_bv"&&r.status==="done")?`<button type="button" data-hv="dating" data-job="${j.id}">time tree</button> `:""}<a class="btn" href="#run">Run tab</a></td></tr>`; }).join("")}</tbody></table></div>`;
}
const VIEWS=["home","prepare","run","branch","bs","site","clade","dating","timetree","summary"];
/* start screen: codeml or MCMCtree; the tabs and the Run list follow the chosen program */
const MODE_VIEWS={codeml:["prepare","branch","bs","site","clade","summary"], mcmctree:["dating","timetree"]};
let MODE="codeml"; try{ const m=localStorage.getItem("codeml-studio.mode"); if(m==="mcmctree"||m==="codeml") MODE=m; }catch(_){}
const jobInMode = j => (j.kind==="dating") === (MODE==="mcmctree");
function setProgram(m){ if(m!=="codeml" && m!=="mcmctree") return; const changed=m!==MODE; MODE=m; try{ localStorage.setItem("codeml-studio.mode",m); }catch(_){}
  document.documentElement.dataset.mode=m;
  document.querySelectorAll("#modeSw button").forEach(b=>b.setAttribute("aria-pressed", String(b.dataset.m===m)));
  document.querySelectorAll("#tabs a[data-mode]").forEach(a=>{ a.hidden = a.dataset.mode!==m; });
  document.querySelectorAll(".mode-card").forEach(c=>{ c.classList.toggle("cur", c.dataset.mode===m); c.setAttribute("aria-pressed", String(c.dataset.mode===m)); });
  $("engine").title = m==="mcmctree" ? "mcmctree / baseml / codeml engine status" : "codeml engine status";
  if(changed && !$("v-run").hidden) renderRun(); }
function route(){
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "home";
  for(const [m,vs] of Object.entries(MODE_VIEWS)) if(vs.includes(v) && MODE!==m) setProgram(m);
  VIEWS.forEach(x=>{ $("v-"+x).hidden = x!==v; });
  document.querySelectorAll("#tabs a").forEach(a=>a.setAttribute("aria-current", a.dataset.view===v ? "page" : "false"));
  if(v==="bs") ensureFrame("bs"); if(v==="site") ensureFrame("site");
  if(v==="summary") renderSummary();
  if(v==="clade") renderClade();
  if(v==="branch") renderBranch();
  if(v==="dating") window.dtRoute?.();
  if(v==="timetree") window.dtResults?.();
  if(v==="run") renderRun();
  if(v==="prepare") requestAnimationFrame(renderPTree);
  window.scrollTo({top:0});
}

/* ======================================================================
   boot
   ====================================================================== */
(async function boot(){
  Engine.init().catch(()=>{});
  initPrepare(); initRun(); initSummary();
  ["bs","site"].forEach(w=>$(FRAMES[w].pick).addEventListener("change",e=>{ const j=JOBS.get(e.target.value); if(j) openInViewer(j,w); }));
  $("homeJobs").addEventListener("click",e=>{ const b=e.target.closest("button[data-hv]"); if(!b) return; const j=JOBS.get(b.dataset.job); if(!j) return; if(b.dataset.hv==="clade") openClade(j); else if(b.dataset.hv==="branch") openBranch(j); else if(b.dataset.hv==="dating") window.dtOpen?.(j); else openInViewer(j,b.dataset.hv); });
  $("clPick").addEventListener("change",()=>renderClade());
  $("brPick").addEventListener("change",()=>renderBranch());
  $("brBody").addEventListener("click",e=>{ const b=e.target.closest("button[data-br]"); if(!b) return;
    if(b.dataset.br==="model"){ BRV.model=b.dataset.v; renderBranch(); }
    if(b.dataset.br==="tsv") saveFile(`${BRV.job?.name||"branch"}_branch_${BRV.model}.tsv`, branchTSV());
    if(b.dataset.br==="svg"){ const svg=$("brTree")?.querySelector("svg"); if(svg) saveFile(`${BRV.job?.name||"branch"}_branch_${BRV.model}.svg`, svgFile(svg), "image/svg+xml"); } });
  $("hReset").addEventListener("click",async()=>{ const b=$("hReset");
    if(b.dataset.confirm!=="1"){ b.dataset.confirm="1"; b.textContent="Really reset? All run history is deleted"; setTimeout(()=>{ if(b.isConnected){ b.dataset.confirm=""; b.textContent="Reset PAML AI Assistant"; } },5000); return; }
    for(const j of JOBS.values()) for(const r of j.runs) if(r.status==="queued") r.status="cancelled";
    for(const live of LIVE.values()){ try{ live.ctrl.cancel(); }catch(_){} }
    try{ ["codeml-studio.par","paml_branchsite_viewer.v1","paml_sitemodel_viewer.v1"].forEach(k=>localStorage.removeItem(k)); }catch(_){}
    try{ DB.db && DB.db.close(); }catch(_){}
    await new Promise(res=>{ try{ const r=indexedDB.deleteDatabase("paml-studio"); r.onsuccess=r.onerror=r.onblocked=()=>res(); }catch(_){ res(); } });
    location.hash="#home"; location.reload(); });
  $("clBody").addEventListener("click",e=>{ const b=e.target.closest("button[data-cl]"); if(!b) return; const a=b.dataset.cl;
    if(a==="model"){ CL.model=b.dataset.v; renderClade(); } if(a==="tsv") saveFile(`${CL.job?.name||"clade"}_clade_${CL.model}_BEB.tsv`, cladeTSV()); });
  $("clBody").addEventListener("change",e=>{ if(e.target.id==="clPP"){ CL.minPP=+e.target.value; renderClade(); } });
  document.addEventListener("click",e=>{ const b=e.target.closest("[data-exjob],[data-exprep]"); if(!b) return;
    if(b.dataset.exjob){ loadExampleJob(b.dataset.exjob); return; }
    setProgram("codeml"); setMode("codon"); loadPrepExample(b.dataset.exprep); location.hash="#prepare";
    toast(b.dataset.exprep==="clade" ? "Clade model C example loaded: primates marked $1. Press Run to compute it." : "Branch-model example loaded: duck and chicken marked #1. Press Run to compute it."); });
  $("btnTryExample").addEventListener("click",()=>{ setProgram("codeml"); setMode("codon"); loadPrepExample(); location.hash="#prepare"; });
  $("btnTryDating").addEventListener("click",()=>{ setProgram("mcmctree"); window.dtExample?.(); location.hash="#dating"; });
  document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>{ setProgram(b.dataset.go); location.hash = b.dataset.go==="mcmctree" ? "#dating" : "#prepare"; }));
  // Home: clicking a card (or Enter/Space on it) chooses that program without leaving Home; the buttons still start it
  document.querySelectorAll(".mode-card").forEach(c=>{
    const pick=()=>{ if(c.dataset.mode!==MODE){ setProgram(c.dataset.mode); toast(c.dataset.mode==="mcmctree" ? "MCMCtree selected: the tabs now show Set up, Run and Time tree." : "codeml selected: the tabs now show Prepare, Run and the result pages."); } };
    c.addEventListener("click",e=>{ if(e.target.closest("button, a, input, select, label")) return; pick(); });
    c.addEventListener("keydown",e=>{ if(e.target!==c) return; if(e.key==="Enter"||e.key===" "){ e.preventDefault(); pick(); } }); });
  $("modeSw").addEventListener("click",e=>{ const b=e.target.closest("button[data-m]"); if(!b || b.dataset.m===MODE) return; setProgram(b.dataset.m);
    const v=location.hash.slice(1); if(v && v!=="home" && v!=="run") location.hash = MODE==="mcmctree" ? "#dating" : "#prepare"; });
  if(window.pamlDesktop) document.documentElement.classList.add("desktop");
  if(window.pamlDesktop?.appInfo){   // About section: version and the data folder (the desktop app has no menu bar on Windows)
    window.pamlDesktop.appInfo().then(i=>{ const el=$("appVer"); if(el) el.textContent=`${i.name} ${i.version} (PAML engine: ${i.engine}; Electron ${i.electron})`; }).catch(()=>{});
    $("openData")?.addEventListener("click",()=>window.pamlDesktop.openDataFolder());
    if(window.pamlDesktop.platform==="darwin"){ const z=$("appInfo"); if(z) z.lastChild.textContent=" · zoom with ⌘ + / ⌘ − / ⌘ 0"; } }
  setProgram(MODE);
  addEventListener("hashchange", route); route();
  let rz; addEventListener("resize",()=>{ clearTimeout(rz); rz=setTimeout(()=>{ if(!$("v-prepare").hidden) renderPTree(); },150); });
  addEventListener("beforeunload",e=>{ if(LIVE.size || queued().length){ e.preventDefault(); e.returnValue=""; } });
  document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible" && LIVE.size) keepAwake(true); });
  await DB.open();
  try{ (await DB.all()).forEach(j=>{ let changed=false; j.runs.forEach(r=>{ if(r.status==="running"||r.status==="queued"){ r.status="interrupted"; changed=true; } }); if(changed){ j.status = j.runs.some(r=>r.status==="done") ? "partial" : "interrupted"; DB.put(j); } JOBS.set(j.id,j); }); }catch(_){}
  renderRun(); renderHomeJobs(); refreshPickers();
})();
