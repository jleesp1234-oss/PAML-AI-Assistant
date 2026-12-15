/* PAML AI Assistant — read MEGA and NEXUS alignments by converting them to FASTA first.
   FASTA, PHYLIP (sequential / interleaved) and Clustal are read directly by parseAlignment.
   Returns FASTA text, or null when the text is neither MEGA nor NEXUS. */
function otherToFasta(text){
  const t = String(text||"").replace(/\r/g,"").replace(/^﻿/,"");
  const fasta = (names, seqs) => names.map((n,i)=>`>${n}\n${seqs[i]}`).join("\n") + "\n";
  const fixName = n => String(n).trim().replace(/^['"]|['"]$/g,"").trim().replace(/\s+/g,"_");
  // identical-to-first-sequence characters (MEGA "identical=.", NEXUS "matchchar=.")
  const applyMatch = (seqs, mc) => { if(!mc) return seqs; const ref=seqs[0]||"";
    return seqs.map((s,i)=> i===0 ? s : s.split("").map((c,j)=> c===mc ? (ref[j]||c) : c).join("")); };

  /* ---- MEGA: "#MEGA", "!Title …;", "!Format …;", then "#name sequence" lines (possibly interleaved) */
  if(/^\s*#mega\b/i.test(t)){
    let body = t.replace(/^\s*#mega[^\n]*\n/i, "");
    let identical = ".";
    const fmt = body.match(/!\s*format([^;]*);/i); if(fmt){ const m=fmt[1].match(/identical\s*=\s*(\S)/i); if(m) identical=m[1]; }
    body = body.replace(/![^;]*;/g, "");                         // commands and comments
    const names=[], seqs=[], idx=new Map(); let cur=-1;
    body.split("\n").forEach(l=>{ const s=l.trim(); if(!s) return;
      if(s.startsWith("#")){ const m=s.match(/^#(\S+)\s*(.*)$/); if(!m) return; const n=fixName(m[1]);
        if(!idx.has(n)){ idx.set(n,names.length); names.push(n); seqs.push(""); } cur=idx.get(n); seqs[cur]+=m[2].replace(/\s/g,""); }
      else if(cur>=0) seqs[cur]+=s.replace(/\s/g,"");            // a wrapped sequence line
    });
    if(!names.length) throw new Error("No sequences found in the MEGA file");
    return fasta(names, applyMatch(seqs, identical==="-"?null:identical));
  }

  /* ---- NEXUS: DATA or CHARACTERS block with a MATRIX */
  if(/^\s*#nexus\b/i.test(t)){
    const noCom = t.replace(/\[[^\]]*\]/g, "");
    const blk = (noCom.match(/begin\s+(?:data|characters)\s*;([\s\S]*?)\bend(?:block)?\s*;/i)||[])[1];
    if(!blk) return null;                                        // e.g. a tree-only NEXUS file
    const fmt = (blk.match(/\bformat\b([^;]*);/i)||[])[1] || "";
    const interleave = /\binterleave(?:\s*=\s*yes)?\b/i.test(fmt) && !/interleave\s*=\s*no/i.test(fmt);
    const mc = (fmt.match(/matchchar\s*=\s*(\S)/i)||[])[1] || null;
    const nchar = +((blk.match(/\bnchar\s*=\s*(\d+)/i)||[])[1] || 0);
    const mat = (blk.match(/\bmatrix\b([\s\S]*?);/i)||[])[1];
    if(!mat) throw new Error("No MATRIX found in the NEXUS file");
    const names=[], seqs=[], idx=new Map(); let cur=-1;
    const nameRe = /^\s*('(?:[^']|'')*'|"[^"]*"|\S+)\s*(.*)$/;
    mat.split("\n").forEach(l=>{ if(!l.trim()) return;
      // in a sequential matrix a long sequence may continue on the next lines without a name
      if(!interleave && cur>=0 && nchar && seqs[cur].length < nchar){ seqs[cur]+=l.replace(/\s/g,""); return; }
      const m=l.match(nameRe); if(!m) return; const n=fixName(m[1].replace(/''/g,"'"));
      if(!idx.has(n)){ idx.set(n,names.length); names.push(n); seqs.push(""); } cur=idx.get(n); seqs[cur]+=m[2].replace(/\s/g,"");
    });
    if(!names.length) throw new Error("No sequences found in the NEXUS matrix");
    return fasta(names, applyMatch(seqs, mc));
  }
  return null;
}
