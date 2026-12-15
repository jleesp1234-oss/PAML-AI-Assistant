/* PAML AI Assistant — 3D structure panel for the result viewers.
   Reads a PDB or mmCIF file, finds which analysed sequence matches a chain best (BLOSUM62
   semi-global alignment), carries the positively selected sites over to residues and draws
   them on a WebGL cartoon (3Dmol.js, BSD-3-Clause, embedded in this page). If WebGL is not
   available, a simple Canvas 2D Cα trace is drawn instead. */
(function(){
"use strict";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---------------- residues ---------------- */
const AA3 = {ALA:"A",ARG:"R",ASN:"N",ASP:"D",CYS:"C",GLN:"Q",GLU:"E",GLY:"G",HIS:"H",ILE:"I",LEU:"L",LYS:"K",MET:"M",PHE:"F",PRO:"P",SER:"S",THR:"T",TRP:"W",TYR:"Y",VAL:"V",
  MSE:"M",SEC:"U",PYL:"O",HID:"H",HIE:"H",HIP:"H",HSD:"H",HSE:"H",HSP:"H",CYX:"C",ASH:"D",GLH:"E",LYN:"K",SEP:"S",TPO:"T",PTR:"Y",CSO:"C",MLY:"K",KCX:"K",HYP:"P",CME:"C",CSD:"C",OCS:"C",NEP:"H",FME:"M"};
const BACKBONE = new Set(["N","C","O","OXT"]);

/* ---------------- parsers ---------------- */
function newStruct(name){ return {name, title:"", id:"", chainMap:new Map(), ss:[]}; }
// AlphaFold model confidence (pLDDT, stored in the B-factor column), in the AlphaFold DB colours
const PLDDT=[[90,"#0053D6","Very high (pLDDT > 90)"],[70,"#65CBF3","Confident (70–90)"],[50,"#FFDB13","Low (50–70)"],[-1,"#FF7D45","Very low (< 50)"]];
function plddtColor(atom){ const b=+atom.b; for(const [t,c] of PLDDT) if(b>t) return c; return PLDDT[3][1]; }
function plddtLegend(){ return `<span class="muted">pLDDT (AlphaFold confidence, read from the B-factor column):</span> `+PLDDT.map(([,c,l])=>`<span class="pl"><i style="background:${c}"></i>${l}</span>`).join(" "); }
function looksAlphaFold(st, name){ return /alphafold/i.test(st?.title||"") || /^AF-[A-Z0-9]+-F\d/i.test(name||""); }
function addAtom(st, ch, resn, resi, ic, name, el, x, y, z){
  let c=st.chainMap.get(ch); if(!c){ c={id:ch, res:[], idx:new Map()}; st.chainMap.set(ch,c); }
  const key=resi+"|"+ic; let r=c.idx.get(key);
  if(!r){ r={resn, aa:AA3[resn], resi, ic, atoms:[], ca:null}; c.idx.set(key,r); c.res.push(r); }
  if(r.atoms.some(a=>a.n===name)) return;          // first altloc wins
  const a={n:name, el, x, y, z}; r.atoms.push(a); if(name==="CA") r.ca=a;
}
function finish(st){
  st.chains=[...st.chainMap.values()].map(c=>({id:c.id, res:c.res.filter(r=>r.ca)})).filter(c=>c.res.length>=5);
  st.chains.forEach(c=>{ c.seq=c.res.map(r=>r.aa).join("");
    c.res.forEach(r=>{ r.ss=""; for(const s of st.ss) if(s.chain===c.id && r.resi>=s.from && r.resi<=s.to){ r.ss=s.type; break; } }); });
  delete st.chainMap;
  if(!st.chains.length) throw new Error("No protein chains (Cα coordinates) found.");
  return st;
}
function parsePDB(text, name){
  const st=newStruct(name);
  for(const line of text.split(/\r?\n/)){
    const rec=line.slice(0,6);
    if(rec==="ENDMDL") break;
    if(rec==="HEADER"){ st.id=line.slice(62,66).trim(); continue; }
    if(rec==="TITLE "){ st.title+=line.slice(10).trim()+" "; continue; }
    if(rec==="HELIX "){ st.ss.push({type:"H", chain:line[19], from:parseInt(line.slice(21,25)), to:parseInt(line.slice(33,37))}); continue; }
    if(rec==="SHEET "){ st.ss.push({type:"E", chain:line[21], from:parseInt(line.slice(22,26)), to:parseInt(line.slice(33,37))}); continue; }
    if(rec!=="ATOM  " && rec!=="HETATM") continue;
    const resn=line.slice(17,20).trim(); if(!AA3[resn]) continue;
    const alt=line[16]; if(alt && alt!==" " && alt!=="A" && alt!=="1") continue;
    const an=line.slice(12,16).trim(); const el=(line.slice(76,78).trim()||an.replace(/[^A-Z]/gi,"")[0]||"C").toUpperCase();
    if(el==="H"||el==="D") continue;
    addAtom(st, line[21]||"A", resn, parseInt(line.slice(22,26)), (line[26]||"").trim(), an, el, +line.slice(30,38), +line.slice(38,46), +line.slice(46,54));
  }
  st.title=st.title.trim(); return finish(st);
}
/* mmCIF: tokenise, read loop_ tables and single items */
function cifTables(text){
  const toks=[]; const lines=text.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){ const l=lines[i];
    if(l.startsWith(";")){ let buf=l.slice(1); while(++i<lines.length && !lines[i].startsWith(";")) buf+="\n"+lines[i]; toks.push({v:buf.trim()}); continue; }
    let j=0; while(j<l.length){ const c=l[j];
      if(c===" "||c==="\t"){ j++; continue; } if(c==="#") break;
      if(c==="'"||c==='"'){ let k=j+1; while(k<l.length && !(l[k]===c && (k+1===l.length || /\s/.test(l[k+1])))) k++; toks.push({v:l.slice(j+1,k)}); j=k+1; continue; }
      let k=j; while(k<l.length && !/\s/.test(l[k])) k++; toks.push({v:l.slice(j,k), bare:true}); j=k; } }
  const tables={}, items={}; let t=0;
  while(t<toks.length){ const v=toks[t].v;
    if(toks[t].bare && v==="loop_"){ t++; const cols=[]; while(t<toks.length && toks[t].bare && toks[t].v.startsWith("_")) cols.push(toks[t++].v);
      const rows=[]; while(t<toks.length && !(toks[t].bare && (toks[t].v==="loop_" || toks[t].v.startsWith("_") || toks[t].v.startsWith("data_")))){ const row=[]; for(let c=0;c<cols.length && t<toks.length;c++) row.push(toks[t++].v); rows.push(row); }
      const cat=cols[0]?.split(".")[0]; if(cat) tables[cat]={cols:cols.map(c=>c.split(".")[1]), rows}; continue; }
    if(toks[t].bare && v.startsWith("_") && t+1<toks.length){ items[v]=toks[t+1].v; t+=2; continue; }
    t++; }
  return {tables, items};
}
function parseCIF(text, name){
  const st=newStruct(name); const {tables, items}=cifTables(text);
  st.title=items["_struct.title"]||""; st.id=items["_entry.id"]||"";
  const A=tables["_atom_site"]; if(!A) throw new Error("No _atom_site table found in the mmCIF file.");
  const ix=n=>A.cols.indexOf(n);
  const iG=ix("group_PDB"), iEl=ix("type_symbol"), iAtom=ix("auth_atom_id")>=0?ix("auth_atom_id"):ix("label_atom_id"), iAlt=ix("label_alt_id"),
    iRes=ix("auth_comp_id")>=0?ix("auth_comp_id"):ix("label_comp_id"), iCh=ix("auth_asym_id")>=0?ix("auth_asym_id"):ix("label_asym_id"),
    iSeq=ix("auth_seq_id")>=0?ix("auth_seq_id"):ix("label_seq_id"), iIns=ix("pdbx_PDB_ins_code"), iX=ix("Cartn_x"), iY=ix("Cartn_y"), iZ=ix("Cartn_z"), iM=ix("pdbx_PDB_model_num");
  let model=null;
  for(const r of A.rows){
    if(iM>=0){ if(model==null) model=r[iM]; else if(r[iM]!==model) break; }
    const resn=r[iRes]; if(!AA3[resn]) continue;
    const alt=iAlt>=0?r[iAlt]:"."; if(alt!=="." && alt!=="?" && alt!=="A" && alt!=="1") continue;
    const el=(iEl>=0?r[iEl]:r[iAtom][0]).toUpperCase(); if(el==="H"||el==="D") continue;
    const ins=iIns>=0 && r[iIns]!=="?" && r[iIns]!=="." ? r[iIns] : "";
    addAtom(st, r[iCh], resn, parseInt(r[iSeq]), ins, r[iAtom].replace(/"/g,""), el, +r[iX], +r[iY], +r[iZ]);
  }
  const C=tables["_struct_conf"]; if(C){ const g=n=>C.cols.indexOf(n); C.rows.forEach(r=>{ if(!/HELX/.test(r[g("conf_type_id")]||"")) return; st.ss.push({type:"H", chain:r[g("beg_auth_asym_id")], from:parseInt(r[g("beg_auth_seq_id")]), to:parseInt(r[g("end_auth_seq_id")])}); }); }
  const E=tables["_struct_sheet_range"]; if(E){ const g=n=>E.cols.indexOf(n); E.rows.forEach(r=>st.ss.push({type:"E", chain:r[g("beg_auth_asym_id")], from:parseInt(r[g("beg_auth_seq_id")]), to:parseInt(r[g("end_auth_seq_id")])})); }
  return finish(st);
}
function parseStructure(text, name){ return /^\s*data_/m.test(text) && /_atom_site\./.test(text) ? parseCIF(text,name) : parsePDB(text,name); }

/* ---------------- pairwise alignment (BLOSUM62, affine gaps, free end gaps) ---------------- */
const B62 = (()=>{ const a="ARNDCQEGHILKMFPSTWYV"; const rows=`4 -1 -2 -2 0 -1 -1 0 -2 -1 -1 -1 -1 -2 -1 1 0 -3 -2 0
-1 5 0 -2 -3 1 0 -2 0 -3 -2 2 -1 -3 -2 -1 -1 -3 -2 -3
-2 0 6 1 -3 0 0 0 1 -3 -3 0 -2 -3 -2 1 0 -4 -2 -3
-2 -2 1 6 -3 0 2 -1 -1 -3 -4 -1 -3 -3 -1 0 -1 -4 -3 -3
0 -3 -3 -3 9 -3 -4 -3 -3 -1 -1 -3 -1 -2 -3 -1 -1 -2 -2 -1
-1 1 0 0 -3 5 2 -2 0 -3 -2 1 0 -3 -1 0 -1 -2 -1 -2
-1 0 0 2 -4 2 5 -2 0 -3 -3 1 -2 -3 -1 0 -1 -3 -2 -2
0 -2 0 -1 -3 -2 -2 6 -2 -4 -4 -2 -3 -3 -2 0 -2 -2 -3 -3
-2 0 1 -1 -3 0 0 -2 8 -3 -3 -1 -2 -1 -2 -1 -2 -2 2 -3
-1 -3 -3 -3 -1 -3 -3 -4 -3 4 2 -3 1 0 -3 -2 -1 -3 -1 3
-1 -2 -3 -4 -1 -2 -3 -4 -3 2 4 -2 2 0 -3 -2 -1 -2 -1 1
-1 2 0 -1 -3 1 1 -2 -1 -3 -2 5 -1 -3 -1 0 -1 -3 -2 -2
-1 -1 -2 -3 -1 0 -2 -3 -2 1 2 -1 5 0 -2 -1 -1 -1 -1 1
-2 -3 -3 -3 -2 -3 -3 -3 -1 0 0 -3 0 6 -4 -2 -2 1 3 -1
-1 -2 -2 -1 -3 -1 -1 -2 -2 -3 -3 -1 -2 -4 7 -1 -1 -4 -3 -2
1 -1 1 0 -1 0 0 0 -1 -2 -2 0 -1 -2 -1 4 1 -3 -2 -2
0 -1 0 -1 -1 -1 -1 -2 -2 -1 -1 -1 -1 -2 -1 1 5 -2 -2 0
-3 -3 -4 -4 -2 -2 -3 -2 -2 -3 -2 -3 -1 1 -4 -3 -2 11 2 -3
-2 -2 -2 -3 -2 -1 -2 -3 2 -1 -1 -2 -1 3 -3 -2 -2 2 7 -1
0 -3 -3 -3 -1 -2 -2 -3 -3 3 1 -2 1 -1 -2 -2 0 -3 -1 4`.split("\n").map(r=>r.trim().split(/\s+/).map(Number));
  const m=new Int8Array(26*26).fill(-1); for(let i=0;i<20;i++) for(let j=0;j<20;j++) m[(a.charCodeAt(i)-65)*26+(a.charCodeAt(j)-65)]=rows[i][j]; return m; })();
const sc = (x,y) => { const i=x.charCodeAt(0)-65, j=y.charCodeAt(0)-65; return (i<0||i>25||j<0||j>25) ? -1 : B62[i*26+j]; };
function align(a, b){
  const n=a.length, m=b.length, W=m+1, GO=11, GE=1, NEG=-1e9;
  const H=new Float32Array((n+1)*W), E=new Float32Array((n+1)*W), F=new Float32Array((n+1)*W), T=new Uint8Array((n+1)*W);
  for(let j=0;j<=m;j++){ E[j]=NEG; F[j]=NEG; } for(let i=0;i<=n;i++){ E[i*W]=NEG; F[i*W]=NEG; }
  for(let i=1;i<=n;i++){ const ai=a[i-1]; for(let j=1;j<=m;j++){ const k=i*W+j;
      const eo=H[k-1]-GO-GE, ee=E[k-1]-GE; let t=0; if(ee>eo){ E[k]=ee; t|=4; } else E[k]=eo;           // gap in a (move along b)
      const fo=H[k-W]-GO-GE, fe=F[k-W]-GE; if(fe>fo){ F[k]=fe; t|=8; } else F[k]=fo;                   // gap in b
      const d=H[k-W-1]+sc(ai,b[j-1]); let h=d, s=0; if(E[k]>h){ h=E[k]; s=1; } if(F[k]>h){ h=F[k]; s=2; }
      H[k]=h; T[k]=t|s; } }
  // free end gaps: best cell on the last row or column
  let bi=n, bj=0, best=NEG; for(let j=0;j<=m;j++) if(H[n*W+j]>best){ best=H[n*W+j]; bi=n; bj=j; } for(let i=0;i<=n;i++) if(H[i*W+m]>best){ best=H[i*W+m]; bi=i; bj=m; }
  const a2b=new Int32Array(n).fill(-1); let i=bi, j=bj, state=0, pairs=0, same=0;
  while(i>0 && j>0){ const k=i*W+j;
    if(state===0){ const s=T[k]&3; if(s===0){ a2b[i-1]=j-1; pairs++; if(a[i-1]===b[j-1]) same++; i--; j--; } else state=s; }
    else if(state===1){ const ext=T[k]&4; j--; if(!ext) state=0; }
    else { const ext=T[k]&8; i--; if(!ext) state=0; } }
  return {a2b, pairs, same, identity: pairs? same/pairs : 0, coverage: n? pairs/n : 0, score:best};
}

/* ---------------- colours (resolved from the viewer's CSS tokens) ---------------- */
let probe=null;
function cssColor(v){ if(!probe){ probe=document.createElement("span"); probe.style.display="none"; document.body.appendChild(probe); } probe.style.color=v; const m=getComputedStyle(probe).color.match(/[\d.]+/g)||[0,0,0]; return m.slice(0,3).map(Number); }
const mix=(a,b,t)=>a.map((x,i)=>Math.round(x+(b[i]-x)*t));
const rgb=c=>`rgb(${c[0]},${c[1]},${c[2]})`;
const PP_VAR = pp => pp>=0.99 ? "--fg" : pp>=0.95 ? "--fg-2" : "--fg-3";
const PP_HEX = {"--fg":"b4144f","--fg-2":"d9608a","--fg-3":"efb3c7"};

/* ---------------- Canvas 2D molecule view ---------------- */
class MolView{
  constructor(canvas, {onPick, onHover}={}){
    this.cv=canvas; this.ctx=canvas.getContext("2d"); this.R=[1,0,0,0,1,0,0,0,1]; this.zoom=1; this.center=[0,0,0]; this.ptrs=new Map(); this.spin=false;
    this.onPick=onPick; this.onHover=onHover; this.labels=true; this.sel=null; this.hover=null; this.active=false;
    const ro=new ResizeObserver(()=>this.resize()); ro.observe(canvas.parentElement); this.resize();
    canvas.addEventListener("pointerdown",e=>{ canvas.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY}); this.active=true; this.spin=false; this.onSpin&&this.onSpin(false); });
    canvas.addEventListener("pointermove",e=>{ const p=this.ptrs.get(e.pointerId);
      if(!p){ this.hoverAt(e); return; }
      if(this.ptrs.size===1){ const dx=e.clientX-p.x, dy=e.clientY-p.y; this.rotate(dy*0.01, dx*0.01); }
      else if(this.ptrs.size===2){ const [a,b]=[...this.ptrs.values()]; const d0=Math.hypot(a.x-b.x,a.y-b.y); p.x=e.clientX; p.y=e.clientY; const [c,d]=[...this.ptrs.values()]; const d1=Math.hypot(c.x-d.x,c.y-d.y); if(d0>0) this.zoomBy(d1/d0); return; }
      p.x=e.clientX; p.y=e.clientY; this.draw(); });
    const up=e=>{ const p=this.ptrs.get(e.pointerId); this.ptrs.delete(e.pointerId); if(p && Math.hypot(e.clientX-p.x0,e.clientY-p.y0)<4){ const h=this.hit(e); if(h && this.onPick) this.onPick(h.site); } };
    canvas.addEventListener("pointerup",up); canvas.addEventListener("pointercancel",e=>this.ptrs.delete(e.pointerId));
    canvas.addEventListener("pointerleave",()=>{ this.active=false; if(this.hover){ this.hover=null; this.onHover&&this.onHover(null); this.draw(); } });
    canvas.addEventListener("wheel",e=>{ if(!this.active && !e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY*0.0015)); },{passive:false});
  }
  resize(){ const w=this.cv.parentElement.clientWidth||600, h=Math.round(Math.min(560, Math.max(320, w*0.68))); const dpr=window.devicePixelRatio||1;
    this.cv.style.height=h+"px"; this.cv.width=Math.round(w*dpr); this.cv.height=Math.round(h*dpr); this.W=w; this.H=h; this.dpr=dpr; this.draw(); }
  rotate(ax, ay){ const cx=Math.cos(ax), sx=Math.sin(ax), cy=Math.cos(ay), sy=Math.sin(ay);
    const Rx=[1,0,0,0,cx,-sx,0,sx,cx], Ry=[cy,0,sy,0,1,0,-sy,0,cy]; this.R=mul(Ry,mul(Rx,this.R)); }
  zoomBy(f){ this.zoom=Math.min(20,Math.max(0.2,this.zoom*f)); this.draw(); }
  setScene(scene){ this.scene=scene; this.prepare(); }
  prepare(){
    const S=this.scene; if(!S) return;
    // smooth Cα trace per chain (Catmull-Rom, 4 points per residue step)
    this.tubes=S.chains.map(ch=>{ const pts=[]; const res=ch.res;
      for(let i=0;i<res.length;i++){ const p1=res[i].ca; if(i+1<res.length){ const p2=res[i+1].ca; const d=dist(p1,p2); if(d>4.4){ pts.push({p:[p1.x,p1.y,p1.z], r:res[i], brk:true}); continue; }
          const p0=i>0 && dist(res[i-1].ca,p1)<4.4 ? res[i-1].ca : p1, p3=i+2<res.length && dist(p2,res[i+2].ca)<4.4 ? res[i+2].ca : p2;
          for(let s=0;s<4;s++){ const t=s/4; pts.push({p:cr(p0,p1,p2,p3,t), r: t<0.5?res[i]:res[i+1]}); } }
        else pts.push({p:[p1.x,p1.y,p1.z], r:res[i], brk:true}); }
      return {focus:ch.focus, pts}; });
    // marks: side-chain centroid (Cα for Gly) plus side-chain bonds
    this.marks=(S.marks||[]).map(mk=>{ const r=mk.res; const sc=r.atoms.filter(a=>!BACKBONE.has(a.n)&&a.n!=="CA"); const src=sc.length?sc:[r.ca];
      const c=[0,1,2].map(k=>src.reduce((s,a)=>s+[a.x,a.y,a.z][k],0)/src.length);
      const atoms=r.atoms.filter(a=>!BACKBONE.has(a.n)); const bonds=[];
      for(let i=0;i<atoms.length;i++) for(let j=i+1;j<atoms.length;j++) if(dist(atoms[i],atoms[j])<1.95) bonds.push([atoms[i],atoms[j]]);
      return {...mk, c, bonds}; });
    this.fit();
  }
  fit(){ const S=this.scene; if(!S) return; const pts=[]; S.chains.filter(c=>c.focus).forEach(c=>c.res.forEach(r=>pts.push(r.ca))); if(!pts.length) S.chains.forEach(c=>c.res.forEach(r=>pts.push(r.ca)));
    this.center=[0,1,2].map(k=>pts.reduce((s,a)=>s+[a.x,a.y,a.z][k],0)/pts.length);
    // fit to the bulk of the chain (92nd percentile) so a floppy terminus does not shrink everything
    const ds=pts.map(a=>Math.hypot(a.x-this.center[0],a.y-this.center[1],a.z-this.center[2])).sort((a,b)=>a-b);
    this.radius=Math.max(8, ds[Math.floor(ds.length*0.92)]||ds[ds.length-1]);
    this.zoom=1; this.R=[1,0,0,0,1,0,0,0,1]; this.draw(); }
  focusOn(site){ const mk=this.marks?.find(m=>m.site===site); this.sel=site; if(!mk){ this.draw(); return; }
    const from=this.center.slice(), to=mk.c, z0=this.zoom, z1=Math.max(this.zoom,1.8); const t0=performance.now();
    const step=now=>{ const t=Math.min(1,(now-t0)/450), e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2; this.center=from.map((v,i)=>v+(to[i]-v)*e); this.zoom=z0+(z1-z0)*e; this.draw(); if(t<1) requestAnimationFrame(step); };
    requestAnimationFrame(step); }
  proj(p){ const R=this.R, x=p[0]-this.center[0], y=p[1]-this.center[1], z=p[2]-this.center[2];
    const s=this.scale; return [this.W/2+(R[0]*x+R[1]*y+R[2]*z)*s, this.H/2-(R[3]*x+R[4]*y+R[5]*z)*s, R[6]*x+R[7]*y+R[8]*z]; }
  hit(e){ if(!this.screenMarks) return null; const r=this.cv.getBoundingClientRect(); const x=e.clientX-r.left, y=e.clientY-r.top; let best=null;
    for(const m of this.screenMarks){ const d=Math.hypot(m.x-x,m.y-y); if(d<=Math.max(8,m.r) && (!best||m.z>best.z)) best=m; } return best; }
  hoverAt(e){ const h=this.hit(e); this.cv.style.cursor = h ? "pointer" : "grab"; const id=h?h.site:null; if(id!==this.hover){ this.hover=id; this.onHover&&this.onHover(h, e); this.draw(); } else if(h) this.onHover&&this.onHover(h, e); }
  draw(){
    const ctx=this.ctx; if(!ctx) return; const dpr=this.dpr||1; ctx.setTransform(dpr,0,0,dpr,0,0);
    const bg=cssColor("var(--surface)"), ink=cssColor("var(--ink)"), base=cssColor("var(--bgb)"), faint=cssColor("var(--line)"), helix=mix(base,cssColor("var(--ok)"),0.35), sheet=mix(base,cssColor("var(--warn)"),0.4);
    ctx.fillStyle=rgb(bg); ctx.fillRect(0,0,this.W,this.H);
    if(!this.scene){ return; }
    this.scale = Math.min(this.W,this.H)/(2.15*this.radius)*this.zoom;
    const prims=[]; let zmin=1e9, zmax=-1e9;
    const tubes=this.tubes.map(t=>({focus:t.focus, pts:t.pts.map(q=>{ const s=this.proj(q.p); if(s[2]<zmin) zmin=s[2]; if(s[2]>zmax) zmax=s[2]; return {s, r:q.r, brk:q.brk}; })}));
    const fog = z => zmax>zmin ? (zmax-z)/(zmax-zmin) : 0;   // 0 = nearest
    tubes.forEach(t=>{ for(let i=0;i+1<t.pts.length;i++){ const a=t.pts[i], b=t.pts[i+1]; if(a.brk) continue;
        const ss=a.r.ss; const w=(ss==="H"?1.25:ss==="E"?1.0:0.55)*this.scale*(t.focus?1:0.8);
        const col=t.focus ? (ss==="H"?helix:ss==="E"?sheet:base) : faint;
        prims.push({z:(a.s[2]+b.s[2])/2, f:ctx=>{ const fz=fog((a.s[2]+b.s[2])/2); ctx.strokeStyle=rgb(mix(col,bg,fz*0.65)); ctx.lineWidth=Math.max(1.2,w); ctx.beginPath(); ctx.moveTo(a.s[0],a.s[1]); ctx.lineTo(b.s[0],b.s[1]); ctx.stroke(); }}); } });
    this.screenMarks=[];
    (this.marks||[]).forEach(m=>{ const col=cssColor(`var(${PP_VAR(m.pp)})`);
      m.bonds.forEach(([p,q])=>{ const a=this.proj([p.x,p.y,p.z]), b=this.proj([q.x,q.y,q.z]); prims.push({z:(a[2]+b[2])/2, f:ctx=>{ ctx.strokeStyle=rgb(mix(col,bg,fog((a[2]+b[2])/2)*0.5)); ctx.lineWidth=Math.max(1.5,0.32*this.scale); ctx.beginPath(); ctx.moveTo(a[0],a[1]); ctx.lineTo(b[0],b[1]); ctx.stroke(); }}); });
      const c=this.proj(m.c); const r=Math.max(4,1.7*this.scale); const isSel=this.sel===m.site, isHov=this.hover===m.site;
      this.screenMarks.push({x:c[0], y:c[1], z:c[2], r, site:m.site, m});
      prims.push({z:c[2]+0.01, f:ctx=>{ const fz=fog(c[2])*0.45; const cc=mix(col,bg,fz); const g=ctx.createRadialGradient(c[0]-r*0.35,c[1]-r*0.35,r*0.1,c[0],c[1],r);
        g.addColorStop(0,rgb(mix(cc,[255,255,255],0.55))); g.addColorStop(0.55,rgb(cc)); g.addColorStop(1,rgb(mix(cc,[0,0,0],0.35)));
        ctx.fillStyle=g; ctx.beginPath(); ctx.arc(c[0],c[1],r,0,Math.PI*2); ctx.fill();
        if(isSel||isHov){ ctx.strokeStyle=rgb(ink); ctx.lineWidth=2; ctx.beginPath(); ctx.arc(c[0],c[1],r+3,0,Math.PI*2); ctx.stroke(); } }});
    });
    prims.sort((a,b)=>a.z-b.z); ctx.lineCap="round"; prims.forEach(p=>p.f(ctx));
    if(this.labels){ ctx.font=`600 ${12}px "IBM Plex Mono", ui-monospace, monospace`; ctx.textBaseline="middle"; ctx.lineJoin="round";
      [...this.screenMarks].sort((a,b)=>a.z-b.z).forEach(s=>{ const t=s.m.label; const x=s.x+s.r+4, y=s.y-s.r*0.6; ctx.lineWidth=3.5; ctx.strokeStyle=rgb(bg); ctx.strokeText(t,x,y); ctx.fillStyle=rgb(ink); ctx.fillText(t,x,y); }); }
  }
}
function mul(A,B){ const C=new Array(9); for(let i=0;i<3;i++) for(let j=0;j<3;j++) C[i*3+j]=A[i*3]*B[j]+A[i*3+1]*B[3+j]+A[i*3+2]*B[6+j]; return C; }
function dist(a,b){ return Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z); }
function cr(p0,p1,p2,p3,t){ const t2=t*t, t3=t2*t; return ["x","y","z"].map(k=>0.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3)); }

/* ---------------- WebGL cartoon view (3Dmol.js) ---------------- */
let libPromise=null;
function ensureLib(){
  if(window.$3Dmol) return Promise.resolve(true);
  if(libPromise) return libPromise;
  const el=document.getElementById("lib-3dmol"); if(!el || typeof DecompressionStream==="undefined") return Promise.resolve(false);
  libPromise=(async()=>{ try{
      const bin=Uint8Array.from(atob(el.textContent.trim()), c=>c.charCodeAt(0));
      const code=await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
      (0,Function)(code)(); return !!window.$3Dmol;
    }catch(e){ console.error(e); return false; } })();
  return libPromise;
}
function webglOK(){ try{ const c=document.createElement("canvas"); return !!(c.getContext("webgl2")||c.getContext("webgl")); }catch(_){ return false; } }
const hex = c => "#"+c.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
class GLView{
  constructor(stage, {onPick, onHover}={}){
    this.gl=true; this.onPick=onPick; this.onHover=onHover; this.labels=true; this.colorMode="grey"; this.sel=null; this.hover=null; this.spinning=false;
    this.el=document.createElement("div"); this.el.className="pdb-gl"; stage.prepend(this.el);
    this.size(); this.v=$3Dmol.createViewer(this.el, {backgroundColor:hex(cssColor("var(--surface)")), antialias:true, hoverDuration:60});
    new ResizeObserver(()=>{ this.size(); this.v.resize(); this.v.render(); }).observe(stage);
  }
  size(){ const w=this.el.parentElement.clientWidth||600; this.el.style.height=Math.round(Math.min(600, Math.max(340, w*0.7)))+"px"; }
  setScene(scene, text){
    const fmt=/^\s*data_/m.test(text) && /_atom_site\./.test(text) ? "cif" : "pdb";
    if(text!==this.text){ this.v.clear(); this.m=this.v.addModel(text, fmt, {keepH:false}); this.text=text; this.fresh=true; }
    this.scene=scene; this.focus=scene.chains.find(c=>c.focus)?.id; this.restyle();
    if(this.fresh){ this.fresh=false; this.fit(); }
  }
  restyle(){
    const v=this.v, S=this.scene; if(!S) return; const ch=this.focus;
    v.setBackgroundColor(hex(cssColor("var(--surface)")));
    v.setStyle({}, {}); v.removeAllLabels(); v.setHoverable({}, false); v.setClickable({}, false);
    const cart = this.colorMode==="rainbow" ? {color:"spectrum"} : this.colorMode==="ss" ? {colorscheme:"ssPyMol"} : this.colorMode==="plddt" ? {colorfunc:plddtColor} : {color:"#c8c8c8"};
    v.setStyle({chain:ch}, {cartoon:{...cart, arrows:true}});
    v.setStyle({not:{chain:ch}, hetflag:false}, {cartoon:{color:"#e2e2e2", opacity:0.55}});
    v.addStyle({hetflag:true, not:{resn:["HOH","WAT","DOD"]}}, {stick:{radius:0.14, colorscheme:"grayCarbon"}});
    const ink=hex(cssColor("var(--ink)")), bg=hex(cssColor("var(--surface)"));
    (S.marks||[]).forEach(mk=>{ const col="#"+PP_HEX[PP_VAR(mk.pp)], on=this.sel===mk.site;
      const r={chain:ch, resi:mk.res.resi};
      v.addStyle({...r, not:{atom:["N","C","O","OXT"]}}, {stick:{color:col, radius:on?0.3:0.22}});
      v.addStyle({...r, atom:"CA"}, {sphere:{color:col, radius:on?1.3:0.95}});
      if(this.labels || on){ const ca=mk.res.ca; v.addLabel(mk.label, {position:{x:ca.x, y:ca.y, z:ca.z}, fontSize:on?14:12, fontColor:ink, backgroundColor:bg, backgroundOpacity:on?0.95:0.7,
          borderThickness:on?1:0, borderColor:col, inFront:true, alignment:"bottomLeft", screenOffset:{x:6, y:-6}, font:"IBM Plex Mono, ui-monospace, monospace"}); } });
    const resis=(S.marks||[]).map(m=>m.res.resi);
    if(resis.length){ const byResi=new Map((S.marks||[]).map(m=>[m.res.resi, m]));
      v.setHoverable({chain:ch, resi:resis}, true, atom=>{ const mk=byResi.get(atom.resi); if(!mk) return; const q=v.modelToScreen(mk.res.ca), r=this.el.getBoundingClientRect(), p={x:q.x-(r.left+window.pageXOffset), y:q.y-(r.top+window.pageYOffset)};
          this.onHover&&this.onHover({x:p.x, y:p.y, m:mk}); this.el.style.cursor="pointer"; },
        ()=>{ this.onHover&&this.onHover(null); this.el.style.cursor=""; });
      v.setClickable({chain:ch, resi:resis}, true, atom=>{ const mk=byResi.get(atom.resi); if(mk && this.onPick) this.onPick(mk.site); }); }
    v.render();
  }
  draw(){ this.restyle(); }
  fit(){ this.v.zoomTo({chain:this.focus}); this.v.zoom(0.92); this.v.render(); }
  focusOn(site){ this.sel=site; this.restyle(); const mk=this.scene?.marks?.find(m=>m.site===site); if(mk) this.v.center({chain:this.focus, resi:mk.res.resi}, 450); }
  zoomBy(f){ this.v.zoom(f, 200); }
  setSpin(on){ this.spinning=on; this.v.spin(on?"y":false, 0.6); }
  png(){ this.v.render(); return this.v.pngURI(); }
  getState(){ return this.v.getView(); }
  setState(s){ if(s) this.v.setView(s); }
}

/* ---------------- panel ---------------- */
const P3 = { st:null, text:null, name:null, matches:[], row:null, chain:null, minPP:0.5, color:"grey", view:null, mapped:[] };
function data(){ try{ return {sites:(typeof M!=="undefined" && M && M.sites)||[], prot:(typeof M!=="undefined" && M && M.prot)||null, map:(typeof M!=="undefined" && M && M.map)||null}; }catch(_){ return {sites:[],prot:null,map:null}; } }
function buildPanel(){
  const sec=document.createElement("section"); sec.className="panel"; sec.id="pdbPanel";
  sec.innerHTML=`<div class="panel-h"><h2>3D structure</h2><span class="sub">Positively selected sites on a PDB or mmCIF structure</span></div>
    <div class="pdb-in" id="pdbDrop">
      <label class="btn" for="pdbFile">Structure file (.pdb · .cif)<input type="file" id="pdbFile" accept=".pdb,.ent,.cif,.mmcif,.txt" style="position:absolute;width:1px;height:1px;opacity:0"></label>
      <span class="muted" style="font-size:12.5px">or</span>
      <input type="text" id="pdbId" placeholder="PDB ID (e.g. 2ENG)" autocomplete="off" size="11"><button type="button" id="pdbFetch">Fetch from RCSB</button>
      <input type="text" id="afId" placeholder="UniProt ID" autocomplete="off" size="11"><button type="button" id="afFetch">Fetch from AlphaFold</button>
      <button type="button" id="pdbClear" hidden>Remove structure</button>
    </div>
    <p class="hint" style="margin:6px 0 0">You can also drop a structure file here. The analysed sequence that best matches the structure is found, and alignment positions are carried over to the structure’s residue numbers. Homologous structures work too.</p>
    <div class="notes" id="pdbNotes" style="margin-top:8px"></div>
    <div id="pdbBody" hidden>
      <div class="pdb-match">
        <label>Sequence <select id="pdbRow"></select></label><label>Chain <select id="pdbChain"></select></label><span id="pdbStat" class="muted"></span>
      </div>
      <div class="pdb-stage"><canvas id="pdbCanvas" aria-label="3D structure with positively selected sites"></canvas><div class="pdb-tip" id="pdbTip" hidden></div></div>
      <div class="pdb-tools">
        <button type="button" id="pdbReset">Reset view</button><button type="button" id="pdbSpin">Spin</button>
        <button type="button" id="pdbZoomIn" aria-label="Zoom in">＋</button><button type="button" id="pdbZoomOut" aria-label="Zoom out">－</button>
        <label>Colour <select id="pdbColor"><option value="grey">Grey</option><option value="ss">Secondary structure</option><option value="rainbow">Rainbow (N→C)</option><option value="plddt">pLDDT (AlphaFold)</option></select></label>
        <label class="check"><input type="checkbox" id="pdbLabels" checked> Labels</label>
        <label>Min P <select id="pdbPP"><option value="0.5">0.50</option><option value="0.95">0.95</option><option value="0.99">0.99</option></select></label>
        <span style="flex:1"></span>
        <button type="button" id="pdbPng">Save PNG</button><button type="button" id="pdbPml">PyMOL script</button><button type="button" id="pdbCxc">ChimeraX script</button>
      </div>
      <div class="pdb-legend" id="pdbLegend" hidden></div>
      <p class="hint" style="margin:4px 0 0" id="pdbHint">Drag to rotate, scroll or pinch to zoom, right-drag (or Ctrl-drag) to move. Click a site to select it in the table and alignment.</p>
      <div class="scroll-x" id="pdbTable" style="margin-top:10px"></div>
    </div>`;
  const style=document.createElement("style");
  style.textContent=`.pdb-in{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.pdb-in input[type=text]{font:inherit;font-size:12.5px;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:6px;padding:5px 8px;width:9.5em;max-width:100%}
.pdb-in.over{outline:2px dashed var(--fg);outline-offset:6px;border-radius:8px}
.pdb-match{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font-size:12.5px;margin:6px 0 10px}
.pdb-match label{display:inline-flex;gap:6px;align-items:center}
.pdb-stage{position:relative;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--surface)}
.pdb-stage canvas{display:block;width:100%;touch-action:none;cursor:grab}
.pdb-gl{position:relative;width:100%}
.pdb-stage.gl > canvas#pdbCanvas{display:none}
.pdb-tip{position:absolute;pointer-events:none;background:var(--ink);color:var(--surface);font-size:12px;padding:5px 8px;border-radius:6px;max-width:260px;line-height:1.4;z-index:2}
.pdb-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px;font-size:12.5px}
.pdb-tools label{display:inline-flex;gap:5px;align-items:center}
#pdbTable tr{cursor:pointer} #pdbTable tr:hover td{background:var(--surface-2)} #pdbTable tr.sel td{background:var(--fg-tint)}
.pdb-legend{font-size:12px;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;margin:6px 0 2px} .pdb-legend .pl{display:inline-flex;align-items:center;gap:5px} .pdb-legend i{display:inline-block;width:12px;height:12px;border-radius:2px}
#pdbTable td.mm{color:var(--warn)} #pdbTable td.ok2{color:var(--ok)}`;
  document.head.appendChild(style);
  $("aln").closest("section").after(sec);
  // inputs
  const drop=$("pdbDrop");
  ["dragenter","dragover"].forEach(ev=>sec.addEventListener(ev,e=>{ if([...(e.dataTransfer?.types||[])].includes("Files")){ e.preventDefault(); e.stopPropagation(); drop.classList.add("over"); } }));
  ["dragleave","drop"].forEach(ev=>sec.addEventListener(ev,e=>{ if(ev==="dragleave" && sec.contains(e.relatedTarget)) return; drop.classList.remove("over"); }));
  sec.addEventListener("drop",async e=>{ const f=e.dataTransfer?.files?.[0]; if(!f) return; e.preventDefault(); e.stopPropagation(); load(await f.text(), f.name); });
  $("pdbFile").addEventListener("change",async e=>{ const f=e.target.files[0]; e.target.value=""; if(f) load(await f.text(), f.name); });
  $("pdbFetch").addEventListener("click",()=>{ const id=$("pdbId").value.trim().toUpperCase(); if(!/^[0-9][A-Z0-9]{3}$/.test(id)){ note([["err","A PDB ID is four characters starting with a digit (e.g. 2ENG)."]]); return; }
    fetchText([`https://files.rcsb.org/download/${id}.cif`,`https://files.rcsb.org/download/${id}.pdb`], `${id}.cif`); });
  $("afFetch").addEventListener("click",()=>{ const id=$("afId").value.trim().toUpperCase(); if(!/^[A-Z0-9]{6,10}$/.test(id)){ note([["err","Enter a UniProt accession (e.g. P00698)."]]); return; }
    fetchText([4,3,2,1].map(v=>`https://alphafold.ebi.ac.uk/files/AF-${id}-F1-model_v${v}.pdb`), `AF-${id}-F1.pdb`); });
  $("pdbClear").addEventListener("click",()=>{ P3.st=null; P3.text=null; P3.name=null; $("pdbBody").hidden=true; $("pdbClear").hidden=true; note([]); showLegend(); saveHook(); });
  $("pdbRow").addEventListener("change",e=>{ P3.row=+e.target.value; P3.chain=bestChainFor(P3.row); render(true); window.dispatchEvent(new CustomEvent("pdbrow",{detail:P3.row})); });
  $("pdbChain").addEventListener("change",e=>{ P3.chain=e.target.value; render(true); });
  $("pdbPP").addEventListener("change",e=>{ P3.minPP=+e.target.value; render(false); });
  $("pdbLabels").addEventListener("change",e=>{ if(P3.view){ P3.view.labels=e.target.checked; P3.view.draw(); } });
  $("pdbColor").addEventListener("change",e=>{ P3.color=e.target.value; if(P3.view){ P3.view.colorMode=P3.color; P3.view.draw(); } showLegend(); saveHook(); });
  $("pdbReset").addEventListener("click",()=>P3.view&&P3.view.fit());
  $("pdbZoomIn").addEventListener("click",()=>P3.view&&P3.view.zoomBy(1.25)); $("pdbZoomOut").addEventListener("click",()=>P3.view&&P3.view.zoomBy(0.8));
  $("pdbSpin").addEventListener("click",()=>{ const v=P3.view; if(!v) return;
    if(v.gl){ v.setSpin(!v.spinning); $("pdbSpin").setAttribute("aria-pressed", v.spinning); return; }
    v.spin=!v.spin; $("pdbSpin").setAttribute("aria-pressed", v.spin); if(v.spin){ const tick=()=>{ if(!v.spin) return; v.rotate(0,0.012); v.draw(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); } });
  $("pdbPng").addEventListener("click",()=>{ if(!P3.view) return; let url; if(P3.view.gl) url=P3.view.png(); else { P3.view.draw(); url=$("pdbCanvas").toDataURL("image/png"); }
    const a=document.createElement("a"); a.href=url; a.download=`${stem()}_BEB_3D.png`; document.body.appendChild(a); a.click(); setTimeout(()=>a.remove(),500); });
  $("pdbPml").addEventListener("click",()=>dl(`${stem()}_BEB.pml`, pymol()));
  $("pdbCxc").addEventListener("click",()=>dl(`${stem()}_BEB.cxc`, chimerax()));
  $("pdbTable").addEventListener("click",e=>{ const tr=e.target.closest("tr[data-site]"); if(tr && typeof selectSite==="function") selectSite(+tr.dataset.site, true); });
}
function stem(){ return String(P3.name||"structure").replace(/\.[^.]+$/,"").replace(/[^\w.-]+/g,"_"); }
function dl(name, text){ const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"})); a.download=name; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },800); }
function note(list){ $("pdbNotes").innerHTML=list.map(([k,t])=>`<div class="note ${k}"><span class="dot"></span><span>${esc(t)}</span></div>`).join(""); }
async function fetchText(urls, name){
  note([["info","Downloading the structure…"]]);
  for(const u of urls){ try{ const r=await fetch(u); if(r.ok){ const t=await r.text(); load(t, name.replace(/\.(cif|pdb)$/i, u.endsWith(".cif")?".cif":".pdb")); return; } }catch(_){ } }
  note([["err","Could not download the structure. Check the connection and the ID, or download the file yourself and add it (browsers may block outside requests when this page is opened as a local file)."]]);
}
function load(text, name){
  P3.example=false;
  try{ P3.st=parseStructure(text, name); P3.text=text; P3.name=name; }
  catch(e){ note([["err","Could not read the structure file: "+e.message]]); return; }
  $("pdbClear").hidden=false; P3.row=null; P3.chain=null; P3.key=null; render(true); showLegend(); saveHook();
}
/* align every analysed sequence with every distinct chain; remember the best pair */
function protKey(prot){ return prot ? prot.names.join("|")+"#"+prot.seqs.map(s=>s.length+s.slice(0,40)).join("|") : ""; }
function match(){
  const {prot, map}=data(); P3.matches=[]; P3.key=protKey(prot)+"@"+(P3.name||""); if(!P3.st || !prot) return;
  const rows = map?.rows?.length ? map.rows : prot.names.map((_,i)=>i);
  const uniq=new Map(); P3.st.chains.forEach(c=>{ if(!uniq.has(c.seq)) uniq.set(c.seq,[]); uniq.get(c.seq).push(c.id); });
  rows.forEach(r=>{ const seq=prot.seqs[r].replace(/[-.~?]/g,"").toUpperCase(); if(!seq) return;
    for(const [cs, ids] of uniq){ const a=align(seq, cs); P3.matches.push({row:r, chains:ids, a, q:a.identity*Math.min(1,a.coverage)}); } });
  P3.matches.sort((x,y)=>y.q-x.q);
}
function bestChainFor(row){ const m=P3.matches.find(x=>x.row===row); return m ? m.chains[0] : P3.st?.chains[0]?.id; }
function currentMatch(){ return P3.matches.find(m=>m.row===P3.row && m.chains.includes(P3.chain)) || null; }
function render(refit){
  if(!P3.st){ $("pdbBody").hidden=true; return; }
  const {sites, prot, map}=data(); const notes=[];
  const st=P3.st; const nres=st.chains.reduce((s,c)=>s+c.res.length,0);
  notes.push(["ok",`Structure: ${P3.name}${st.title?` — ${st.title.slice(0,90)}`:""} · ${st.chains.length} chain${st.chains.length>1?"s":""} · ${nres} residues`]);
  if(!prot || !map){ notes.push(["warn","Sites can be mapped onto the structure only with a protein alignment. Add one in the input files above."]); note(notes); $("pdbBody").hidden=true; return; }
  if(P3.key!==protKey(prot)+"@"+(P3.name||"")){ match(); if(!P3.matches.some(m=>m.row===P3.row)) P3.row=null; }
  if(P3.row==null){ const b=P3.matches[0]; if(b){ P3.row=b.row; P3.chain=b.chains[0]; } }
  if(!st.chains.some(c=>c.id===P3.chain)) P3.chain=bestChainFor(P3.row);
  const rows=[...new Set(P3.matches.map(m=>m.row))];
  $("pdbRow").innerHTML=rows.map(r=>{ const m=P3.matches.find(x=>x.row===r); return `<option value="${r}" ${r===P3.row?"selected":""}>${esc(prot.names[r])} · ${Math.round(m.a.identity*100)}%</option>`; }).join("");
  $("pdbChain").innerHTML=st.chains.map(c=>{ const m=P3.matches.find(x=>x.row===P3.row && x.chains.includes(c.id)); return `<option value="${esc(c.id)}" ${c.id===P3.chain?"selected":""}>${esc(c.id)} · ${c.res.length} res${m?` · ${Math.round(m.a.identity*100)}%`:""}</option>`; }).join("");
  const cm=currentMatch(); const chain=st.chains.find(c=>c.id===P3.chain);
  if(!cm || !chain){ note(notes); return; }
  $("pdbStat").textContent=`identity ${(cm.a.identity*100).toFixed(1)}% · coverage ${(cm.a.coverage*100).toFixed(0)}% (BLOSUM62 alignment)`;
  const unrelated = cm.a.identity<0.25 || cm.a.coverage<0.4;
  if(unrelated) notes.push(["err",`${prot.names[P3.row]} and chain ${P3.chain} barely match (identity ${(cm.a.identity*100).toFixed(0)}%, coverage ${(cm.a.coverage*100).toFixed(0)}%). This looks like a different protein, so no sites are shown.`]);
  else if(cm.a.identity<0.3) notes.push(["warn",`Distant homolog (identity ${(cm.a.identity*100).toFixed(0)}%). Treat site positions as approximate.`]);
  else if(cm.a.identity<0.9) notes.push(["warn",`Homologous structure (identity ${(cm.a.identity*100).toFixed(0)}%). Sites are transferred through a sequence alignment, so residues may differ.`]);
  else notes.push(["ok",`${prot.names[P3.row]} ↔ chain ${P3.chain}: identity ${(cm.a.identity*100).toFixed(1)}%, coverage ${(cm.a.coverage*100).toFixed(0)}%`]);
  // alignment column → residue index of the chosen sequence
  const rowSeq=prot.seqs[P3.row]; const colToRes=new Int32Array(rowSeq.length).fill(-1); let k=0;
  for(let c=0;c<rowSeq.length;c++){ if(!"-.~?".includes(rowSeq[c])) colToRes[c]=k++; }
  P3.mapped = sites.map(s=>{ const col=map.siteToCol[s.site-1]; const ri = col!=null ? colToRes[col] : -1; const ci = ri>=0 ? cm.a.a2b[ri] : -1; const res= ci>=0 ? chain.res[ci] : null;
    return {s, col, seqAA: ri>=0 ? rowSeq[col].toUpperCase() : null, seqPos: ri>=0 ? ri+1 : null, res}; });
  if(unrelated) P3.mapped.forEach(x=>{ x.res=null; });
  const shown=P3.mapped.filter(x=>x.res && x.s.pp>=P3.minPP);
  const lost=P3.mapped.filter(x=>!x.res && x.s.pp>=P3.minPP);
  if(lost.length && !unrelated) notes.push(["info",`${lost.length} site${lost.length>1?"s":""} (${lost.slice(0,6).map(x=>x.s.aa+x.s.site).join(", ")}${lost.length>6?" …":""}) could not be shown: no matching residue in the structure (missing termini or loops, or a gap in that sequence).`]);
  if(!sites.length) notes.push(["info","No positively selected sites to show."]);
  note(notes); $("pdbBody").hidden=false;
  // view
  const scene={chains:st.chains.map(c=>({...c, focus:c.id===P3.chain})), marks:shown.map(x=>({site:x.s.site, pp:x.s.pp, res:x.res, label:`${x.res.aa||"?"}${x.res.resi}${x.res.ic}`, x}))};
  const selNow=(typeof S!=="undefined" && S) ? S.selSite : null;
  const handlers={onPick:site=>{ if(typeof selectSite==="function") selectSite(site,true); }, onHover:(h,e)=>tip(h,e)};
  const show=()=>{ const V=P3.view; V.labels=$("pdbLabels").checked; V.colorMode=P3.color; V.sel=selNow;
    if(V.gl){ const chainChanged=V.focus!==P3.chain; V.setScene(scene, P3.text); if(refit && chainChanged && !V.fresh) V.fit(); return; }
    const keep = !refit && V.scene ? {R:V.R, zoom:V.zoom, center:V.center} : null;
    V.setScene(scene); if(keep){ Object.assign(V, keep); } V.draw(); };
  if(P3.view){ show(); }
  else { const token=(P3.tok=(P3.tok||0)+1);
    (webglOK() ? ensureLib() : Promise.resolve(false)).then(ok=>{ if(token!==P3.tok || P3.view) { if(P3.view) show(); return; }
      const stage=$("pdbCanvas").parentElement;
      if(ok){ try{ P3.view=new GLView(stage, handlers); stage.classList.add("gl"); }catch(e){ console.error(e); P3.view=null; } }
      if(!P3.view){ P3.view=new MolView($("pdbCanvas"), handlers); $("pdbColor").closest("label").hidden=true;
        $("pdbHint").textContent="WebGL is not available here, so a simple Cα trace is shown. Drag to rotate; click the canvas, then use the wheel to zoom. Click a sphere to select that site."; }
      show(); }); }
  // table
  const sel=(typeof S!=="undefined" && S) ? S.selSite : null;
  $("pdbTable").innerHTML = P3.mapped.length ? `<table><thead><tr><th>PAML site</th><th>Aln column</th><th style="text-align:left">${esc(prot.names[P3.row])}</th><th style="text-align:left">Structure residue</th><th>P(ω&gt;1)</th><th style="text-align:left">Match</th></tr></thead><tbody>${
    P3.mapped.map(x=>{ const same = x.res && x.seqAA && x.res.aa===x.seqAA; return `<tr data-site="${x.s.site}" class="${sel===x.s.site?"sel":""}"><td>${x.s.site}</td><td>${x.col!=null?x.col+1:"–"}</td><td style="text-align:left">${x.seqAA?`${x.seqAA}${x.seqPos}`:"gap"}</td>
      <td style="text-align:left">${x.res?`${esc(P3.chain)}:${x.res.resn} ${x.res.resi}${x.res.ic}`:"–"}</td><td><span style="color:var(${PP_VAR(x.s.pp)});font-weight:600">${x.s.pp.toFixed(3)}</span>${x.s.pp<P3.minPP?' <span class="muted">(hidden)</span>':""}</td>
      <td class="${!x.res?"":same?"ok2":"mm"}" style="text-align:left">${!x.res?"not in structure":same?"same residue":"different residue"}</td></tr>`; }).join("")}</tbody></table>` : "";
}
function tip(h, e){ const el=$("pdbTip"); if(!h){ el.hidden=true; return; } const x=h.m.x; const stage=$("pdbCanvas").parentElement.getBoundingClientRect();
  el.innerHTML=`<b>${esc(h.m.label)}</b> · PAML site ${x.s.site}<br>P(ω&gt;1) = ${x.s.pp.toFixed(3)}${x.s.star?" "+x.s.star:""}<br>${esc(data().prot?.names[P3.row]||"")}: ${x.seqAA||"–"}${x.seqPos||""}`;
  el.hidden=false; const px=Math.min(stage.width-200, h.x+12), py=Math.max(4, h.y-12); el.style.left=px+"px"; el.style.top=py+"px"; }
/* scripts for figure-quality rendering elsewhere */
function showLegend(){ const el=$("pdbLegend"); if(!el) return; const on=P3.color==="plddt" && !!P3.st;
  el.hidden=!on; if(on) el.innerHTML=plddtLegend()+(looksAlphaFold(P3.st,P3.name)?"":` <span class="muted">— this file does not look like an AlphaFold model, so the colours show its B-factors.</span>`); }
function groups(){ const sh=P3.mapped.filter(x=>x.res && x.s.pp>=P3.minPP); const g={"99":[], "95":[], "50":[]}; sh.forEach(x=>{ g[x.s.pp>=0.99?"99":x.s.pp>=0.95?"95":"50"].push(x); }); return g; }
function pymol(){
  const g=groups(), ch=P3.chain; const sel=a=>a.map(x=>`${x.res.resi}${x.res.ic}`).join("+");
  const L=[`# PAML AI Assistant — positively selected sites (P(w>1) >= ${P3.minPP}) on ${P3.name}, chain ${ch}`, `# Mapped via sequence ${data().prot.names[P3.row]}. Run from the folder that holds the structure file: pymol ${stem()}_BEB.pml`,
    `load ${P3.name}`, "hide everything", "show cartoon", ...(P3.color==="plddt" ? ["# pLDDT (B-factor column), AlphaFold DB colours", "color 0xFF7D45", "color 0xFFDB13, b > 50", "color 0x65CBF3, b > 70", "color 0x0053D6, b > 90"] : ["color grey80"]), "set cartoon_transparency, 0.1", "bg_color white"];
  [["99","b4144f","P >= 0.99"],["95","d9608a","0.95 <= P < 0.99"],["50","efb3c7","P < 0.95"]].forEach(([k,hex,lab])=>{ if(!g[k].length) return;
    L.push(`# ${lab}`, `select beb${k}, chain ${ch} and resi ${sel(g[k])}`, `show sticks, beb${k} and not name N+C+O`, `show spheres, beb${k} and name CA`, `color 0x${hex}, beb${k}`); });
  const all=Object.keys(g).filter(k=>g[k].length).map(k=>"beb"+k).join(" or ");
  if(all) L.push("set sphere_scale, 0.6", `label (${all}) and name CA, "%s%s" % (oneletter, resi)`, "set label_size, 18", `orient ${all}`, "deselect");
  return L.join("\n")+"\n"; }
function chimerax(){
  const g=groups(), ch=P3.chain; const spec=a=>`/${ch}:${a.map(x=>`${x.res.resi}${x.res.ic}`).join(",")}`;
  const L=[`# PAML AI Assistant — positively selected sites (P(w>1) >= ${P3.minPP}) on ${P3.name}, chain ${ch}`, `open ${P3.name}`, "hide atoms", "cartoon", P3.color==="plddt" ? "color bfactor palette alphafold" : "color lightgray", "set bgColor white"];
  [["99","#b4144f"],["95","#d9608a"],["50","#efb3c7"]].forEach(([k,hex])=>{ if(!g[k].length) return; L.push(`show ${spec(g[k])} atoms`, `style ${spec(g[k])} stick`, `color ${spec(g[k])} ${hex}`, `label ${spec(g[k])} residues`); });
  const all=[...g["99"],...g["95"],...g["50"]]; if(all.length) L.push(`view ${spec(all)}`);
  return L.join("\n")+"\n"; }

/* ---------------- persistence: keep the structure with the viewer's saved results ---------------- */
function saveHook(){ try{ if(typeof autosave==="function") autosave(); }catch(_){} }
function wrap(){
  if(typeof update==="function"){ const u=update; update=function(...a){ const r=u.apply(this,a); try{ if(P3.st) render(false); }catch(e){ console.error(e); } return r; }; }
  if(typeof selectSite==="function"){ const f=selectSite; selectSite=function(site,scroll){ f(site,scroll); try{ if(P3.view){ const s=(typeof S!=="undefined"&&S)?S.selSite:null; P3.view.sel=s; if(s!=null) P3.view.focusOn(s); else P3.view.draw();
      document.querySelectorAll("#pdbTable tr[data-site]").forEach(tr=>tr.classList.toggle("sel", +tr.dataset.site===s)); } }catch(e){} }; }
  if(typeof snapshot==="function"){ const sn=snapshot; snapshot=function(...a){ const o=sn.apply(this,a); if(P3.text && P3.text.length<1.5e6) o.pdb={text:P3.text, name:P3.name, row:P3.row, chain:P3.chain, minPP:P3.minPP, color:P3.color}; return o; }; }
}
function restore(){
  const tryParse=t=>{ try{ return t ? JSON.parse(t) : null; }catch(_){ return null; } };
  let st = tryParse(($("savedState")||$("embedded-data"))?.textContent?.trim());
  if(!(st && st.pdb)){ try{ if(typeof LS_KEY!=="undefined" && typeof S!=="undefined" && S && !S.example) st=tryParse(localStorage.getItem(LS_KEY)); }catch(_){} }
  if(st && st.pdb && st.pdb.text){ P3.minPP=st.pdb.minPP||0.5; $("pdbPP").value=String(P3.minPP); P3.color=st.pdb.color||"grey"; $("pdbColor").value=P3.color; load(st.pdb.text, st.pdb.name||"structure.pdb"); if(st.pdb.row!=null && P3.matches.some(m=>m.row===st.pdb.row)){ P3.row=st.pdb.row; P3.chain=st.pdb.chain||bestChainFor(P3.row); render(true); } }
}
/* this script is placed before the viewer's own script (so saved copies keep it); start once the page has run */
function start(){ if(!document.getElementById("aln") || document.getElementById("pdbPanel")) return; buildPanel(); wrap(); setTimeout(restore, 0); }
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", start); else start();
// the reference picked in the site table is shown on the structure (when that sequence matches a chain)
function setRow(row){ if(!P3.st || !P3.matches.some(m=>m.row===row) || P3.row===row) return; P3.row=row; P3.chain=bestChainFor(row); render(true); }
// load with display settings (used by the viewers' example: AlphaFold model of duck Mx, P ≥ 0.95, rainbow)
function loadWith(text, name, opt){ opt=opt||{};
  if(opt.minPP!=null){ P3.minPP=opt.minPP; $("pdbPP").value=String(opt.minPP); }
  if(opt.color){ P3.color=opt.color; $("pdbColor").value=opt.color; }
  load(text, name); P3.example=!!opt.example; showLegend(); }
function clear(){ if(P3.st) $("pdbClear").click(); P3.example=false; }
window.PDB3D = { load, loadWith, clear, isExample:()=>!!(P3.st && P3.example), setRow, _p3:P3, _align:align, _parse:parseStructure };
})();
