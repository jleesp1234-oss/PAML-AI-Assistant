/* worker: run one codeml process in a fresh WebAssembly instance */
self.onmessage = function(e){
  const d = e.data; let buf = "", last = Date.now();
  const flush = () => { if(buf){ self.postMessage({type:"out", text:buf}); buf=""; } last = Date.now(); };
  const onOut = s => { buf += s; if(Date.now()-last > 200) flush(); };
  let code = null, err = null; const inputs = new Set(Object.keys(d.files).map(k => k.replace(/^.*[\\/]/,"")));
  // mcmctree (usedata = 3) calls system("baseml tmp0001.ctl"): run that program on the same in-memory files
  const helpers = d.helpers || {};
  const hostSystem = cmd => { const a=cmd.trim().split(/\s+/); const m=helpers[a[0]]; if(!m){ onOut(`\n${a[0]} is not available here.\n`); return -1; }
    onOut(`\n[running ${cmd}]\n`); const sub=new MiniWasiLib.MiniWasi({args:a, shareFrom:w, onStdout:onOut, onStderr:onOut}); return sub.run(m); };
  const w = new MiniWasiLib.MiniWasi({args:d.args, files:d.files, onStdout:onOut, onStderr:onOut, hostSystem});
  try{ const mod = d.module || new WebAssembly.Module(d.bytes); code = w.run(mod); }
  catch(ex){ err = (ex && ex.message) ? ex.message : String(ex); if(/unreachable|out of bounds|stack/i.test(err)) err = (d.args&&d.args[0]||"codeml")+" stopped abnormally ("+err+"). Please check the input files."; }
  flush();
  const files = {}; for(const f of w.listFiles()) if(!inputs.has(f)) files[f] = w.readFile(f);
  self.postMessage({type:"done", code, err, files});
};
