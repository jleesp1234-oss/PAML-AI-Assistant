/* wasi-mini.js — a minimal in-memory WASI (preview1) host for running PAML's codeml.
   Implements only the calls codeml.wasm imports. Flat in-memory file system:
   every path is reduced to its basename, so "../aln.phy" and "aln.phy" are the same file. */
(function(root){
  "use strict";
  const E = {SUCCESS:0, BADF:8, INVAL:28, ISDIR:31, NOENT:44, NOTDIR:54, SPIPE:70, NOSYS:52};
  class WasiExit extends Error { constructor(code){ super("exit "+code); this.code=code; } }
  const enc = new TextEncoder(), dec = new TextDecoder();
  const base = p => { p = String(p).replace(/\\/g,"/").replace(/\/+$/,""); const i=p.lastIndexOf("/"); return i>=0 ? p.slice(i+1) : p; };

  class MiniWasi {
    constructor({args=["codeml"], files={}, onStdout=null, onStderr=null, now=null, shareFrom=null, hostSystem=null}={}){
      this.args = args;
      // shareFrom: run another program (e.g. baseml started by mcmctree) on the same in-memory file system
      this.files = shareFrom ? shareFrom.files : new Map();          // name -> Uint8Array
      this.sizes = shareFrom ? shareFrom.sizes : new Map();          // name -> logical size (data arrays may be over-allocated)
      this.hostSystem = hostSystem;    // handler for system("prog args") calls (mcmctree, usedata = 3)
      for(const [k,v] of Object.entries(files)) this.files.set(base(k), typeof v==="string" ? enc.encode(v) : new Uint8Array(v));
      this.fds = new Map();            // fd -> {kind, name, pos, append}
      this.fds.set(0,{kind:"stdin"}); this.fds.set(1,{kind:"stdout"}); this.fds.set(2,{kind:"stderr"}); this.fds.set(3,{kind:"dir"});
      this.nextFd = 4;
      this.onStdout = onStdout; this.onStderr = onStderr;
      this.now = now || (()=> (typeof performance!=="undefined" ? performance.timeOrigin+performance.now() : Date.now()));
      this.memory = null;
    }
    _data(name){ const d=this.files.get(name); return d ? d.subarray(0, this.sizes.has(name)?this.sizes.get(name):d.length) : null; }
    readFile(name){ const d=this._data(base(name)); return d ? dec.decode(d) : null; }
    readBytes(name){ const d=this._data(base(name)); return d ? d.slice() : null; }
    listFiles(){ return [...this.files.keys()]; }
    _size(name){ return this.sizes.has(name) ? this.sizes.get(name) : (this.files.get(name)||[]).length; }
    _v(){ return new DataView(this.memory.buffer); }
    _u8(){ return new Uint8Array(this.memory.buffer); }
    _str(ptr,len){ return dec.decode(this._u8().slice(ptr, ptr+len)); }
    _grow(f, need){ const cur=this.files.get(f.name); if(cur.length>=need) return cur; let cap=Math.max(need, cur.length*2, 4096); const n=new Uint8Array(cap); n.set(cur); this.files.set(f.name,n); return n; }
    imports(){
      const self=this;
      const wasi = {
        args_sizes_get(argcPtr, bufSizePtr){ const v=self._v(); v.setUint32(argcPtr, self.args.length, true); v.setUint32(bufSizePtr, self.args.reduce((s,a)=>s+enc.encode(a).length+1,0), true); return E.SUCCESS; },
        args_get(argvPtr, bufPtr){ const v=self._v(), u=self._u8(); let p=bufPtr; self.args.forEach((a,i)=>{ v.setUint32(argvPtr+4*i, p, true); const b=enc.encode(a); u.set(b,p); u[p+b.length]=0; p+=b.length+1; }); return E.SUCCESS; },
        environ_sizes_get(cPtr, sPtr){ const v=self._v(); v.setUint32(cPtr,0,true); v.setUint32(sPtr,0,true); return E.SUCCESS; },
        environ_get(){ return E.SUCCESS; },
        clock_time_get(id, precision, outPtr){ const ns = BigInt(Math.round(self.now()*1e6)); self._v().setBigUint64(outPtr, ns, true); return E.SUCCESS; },
        fd_prestat_get(fd, ptr){ if(fd!==3) return E.BADF; const v=self._v(); v.setUint8(ptr,0); v.setUint32(ptr+4,1,true); return E.SUCCESS; },
        fd_prestat_dir_name(fd, ptr, len){ if(fd!==3) return E.BADF; self._u8()[ptr]=47; return E.SUCCESS; },
        fd_fdstat_get(fd, ptr){ const f=self.fds.get(fd); if(!f) return E.BADF; const v=self._v();
          const type = f.kind==="dir" ? 3 : f.kind==="file" ? 4 : 2;
          v.setUint8(ptr, type); v.setUint16(ptr+2, f.append?1:0, true); v.setBigUint64(ptr+8, 0xFFFFFFFFFFFFFFFFn, true); v.setBigUint64(ptr+16, 0xFFFFFFFFFFFFFFFFn, true); return E.SUCCESS; },
        fd_fdstat_set_flags(fd, flags){ const f=self.fds.get(fd); if(!f) return E.BADF; f.append = !!(flags & 1); return E.SUCCESS; },
        path_open(dirfd, dirflags, pathPtr, pathLen, oflags, rb, ri, fdflags, fdOut){
          if(dirfd!==3) return E.BADF;
          const raw=self._str(pathPtr,pathLen); const name=base(raw);
          if(!name || name==="." || (oflags & 2)) return E.NOTDIR;
          const exists=self.files.has(name);
          if(!exists && !(oflags & 1)) return E.NOENT;
          if(exists && (oflags & 4)) return 20; // EEXIST
          if(!exists || (oflags & 8)){ self.files.set(name, new Uint8Array(0)); self.sizes.set(name,0); }
          const fd=self.nextFd++; const f={kind:"file", name, pos:0, append:!!(fdflags&1)};
          self.fds.set(fd,f); self._v().setUint32(fdOut, fd, true); return E.SUCCESS; },
        fd_close(fd){ const f=self.fds.get(fd); if(!f) return E.BADF; if(fd>3) self.fds.delete(fd); return E.SUCCESS; },
        fd_seek(fd, offset, whence, outPtr){ const f=self.fds.get(fd); if(!f) return E.BADF; if(f.kind!=="file") return E.SPIPE;
          const off=Number(offset); let np = whence===0 ? off : whence===1 ? f.pos+off : self._size(f.name)+off;
          if(np<0) return E.INVAL; f.pos=np; self._v().setBigUint64(outPtr, BigInt(np), true); return E.SUCCESS; },
        fd_tell(fd, outPtr){ const f=self.fds.get(fd); if(!f||f.kind!=="file") return E.BADF; self._v().setBigUint64(outPtr, BigInt(f.pos), true); return E.SUCCESS; },
        fd_read(fd, iovs, iovsLen, nreadPtr){ const f=self.fds.get(fd); if(!f) return E.BADF; const v=self._v(), u=self._u8(); let total=0;
          if(f.kind==="stdin"){ v.setUint32(nreadPtr,0,true); return E.SUCCESS; }
          if(f.kind!=="file") return E.BADF;
          const data=self.files.get(f.name), size=self._size(f.name);
          for(let i=0;i<iovsLen;i++){ const p=v.getUint32(iovs+8*i,true), l=v.getUint32(iovs+8*i+4,true); const n=Math.max(0, Math.min(l, size-f.pos)); if(n>0){ u.set(data.subarray(f.pos, f.pos+n), p); f.pos+=n; total+=n; } if(n<l) break; }
          v.setUint32(nreadPtr,total,true); return E.SUCCESS; },
        fd_write(fd, iovs, iovsLen, nwrittenPtr){ const f=self.fds.get(fd); if(!f) return E.BADF; const v=self._v(); const u=self._u8(); let total=0;
          if(f.kind==="stdout"||f.kind==="stderr"){ const parts=[]; for(let i=0;i<iovsLen;i++){ const p=v.getUint32(iovs+8*i,true), l=v.getUint32(iovs+8*i+4,true); parts.push(u.slice(p,p+l)); total+=l; }
            const s=parts.map(b=>dec.decode(b)).join(""); const cb = f.kind==="stdout" ? self.onStdout : self.onStderr; if(cb && s) cb(s);
            v.setUint32(nwrittenPtr,total,true); return E.SUCCESS; }
          if(f.kind!=="file") return E.BADF;
          if(f.append) f.pos=self._size(f.name);
          for(let i=0;i<iovsLen;i++){ const p=v.getUint32(iovs+8*i,true), l=v.getUint32(iovs+8*i+4,true); if(!l) continue;
            const d=self._grow(f, f.pos+l); d.set(self._u8().subarray(p,p+l), f.pos); f.pos+=l; if(f.pos>self._size(f.name)) self.sizes.set(f.name, f.pos); total+=l; }
          v.setUint32(nwrittenPtr,total,true); return E.SUCCESS; },
        proc_exit(code){ throw new WasiExit(code); },
        random_get(ptr,len){ const u=self._u8(); for(let i=0;i<len;i++) u[ptr+i]=(Math.random()*256)|0; return E.SUCCESS; },
        sched_yield(){ return E.SUCCESS; },
      };
      const env = { paml_host_system(ptr, len){ const cmd=self._str(ptr,len); try{ return self.hostSystem ? (self.hostSystem(cmd)|0) : -1; }catch(e){ if(self.onStderr) self.onStderr(`\n[${cmd}] failed: ${e.message||e}\n`); return -1; } } };
      return {wasi_snapshot_preview1: new Proxy(wasi, {get:(t,k)=> k in t ? t[k] : (()=>E.NOSYS)}), env};
    }
    /* run a compiled WebAssembly.Module; returns exit code */
    run(module){
      const inst = new WebAssembly.Instance(module, this.imports());
      this.memory = inst.exports.memory;
      try{ inst.exports._start(); return 0; }
      catch(e){ if(e instanceof WasiExit) return e.code; throw e; }
    }
  }
  const api = {MiniWasi, WasiExit};
  if(typeof module!=="undefined" && module.exports) module.exports=api; else root.MiniWasiLib=api;
})(typeof self!=="undefined" ? self : globalThis);
