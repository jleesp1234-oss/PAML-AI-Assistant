/* ---------------- AI answers in the web version (API keys only) ----------------
   The browser calls Anthropic, Google Gemini or OpenAI directly with the user's own key: nothing passes through any
   other server. Keys are kept for this tab only (sessionStorage) unless the user chooses to remember them in this
   browser (localStorage). No local AI here: Ollama/Gemma set-up needs the desktop app.
   The desktop app does not use this file (it has its own implementation in desktop/main.js). */
(function(){
"use strict";
if(window.pamlDesktop) return;
const PROVIDERS=["anthropic","gemini","openai"];
const DEFAULT_MODEL={anthropic:"claude-sonnet-5-5", gemini:"gemini-3.8-flash", openai:"gpt-6.1-sol"};
const CFG_KEY="pamlai.web.ai", KEYS_KEY="pamlai.web.keys";
const store={
  get(s,k){ try{ return JSON.parse(window[s].getItem(k)||"null"); }catch(_){ return null; } },
  set(s,k,v){ try{ if(v==null) window[s].removeItem(k); else window[s].setItem(k, JSON.stringify(v)); }catch(_){} } };
function load(){
  const c=store.get("localStorage",CFG_KEY)||{};
  c.provider=PROVIDERS.includes(c.provider)?c.provider:"anthropic"; c.models=c.models||{}; c.remember=!!c.remember;
  const keys=(c.remember?store.get("localStorage",KEYS_KEY):store.get("sessionStorage",KEYS_KEY))||{};
  return {c, keys};
}
function save(c, keys){
  store.set("localStorage",CFG_KEY,{provider:c.provider, models:c.models, remember:c.remember});
  if(c.remember){ store.set("localStorage",KEYS_KEY,keys); store.set("sessionStorage",KEYS_KEY,null); }
  else { store.set("sessionStorage",KEYS_KEY,keys); store.set("localStorage",KEYS_KEY,null); }
}
function getConfig(){
  const {c,keys}=load();
  const all=Object.fromEntries(PROVIDERS.map(k=>[k,{model:c.models[k]||"", baseUrl:"", hasKey:!!keys[k]}]));
  return Promise.resolve({provider:c.provider, model:c.models[c.provider]||"", baseUrl:"", hasKey:!!keys[c.provider], all, defaults:DEFAULT_MODEL, remember:c.remember, web:true});
}
function setConfig(n){
  const {c,keys}=load();
  if(n.provider && PROVIDERS.includes(n.provider)) c.provider=n.provider;
  if(n.model!=null) c.models[c.provider]=String(n.model).trim().slice(0,120);
  if(typeof n.remember==="boolean") c.remember=n.remember;
  if(typeof n.apiKey==="string"){ const k=n.apiKey.trim(); if(k) keys[c.provider]=k; else delete keys[c.provider]; }
  save(c, keys); return Promise.resolve(true);
}
async function postJSON(url, headers, body, signal){
  let r;
  try{ r=await fetch(url,{method:"POST", headers:{"content-type":"application/json", ...headers}, body:JSON.stringify(body), signal}); }
  catch(err){ if(err.name==="AbortError") throw err; throw new Error("Could not reach the AI service (no internet connection, or the browser or a network filter blocked the request)."); }
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(j?.error?.message || (typeof j?.error==="string"?j.error:"") || `HTTP ${r.status}`);
  return j;
}
async function ask({system, messages, web}){
  const {c,keys}=load(); const provider=c.provider, key=keys[provider]||"", model=c.models[provider]||DEFAULT_MODEL[provider];
  if(!key) throw new Error("No API key. Paste your Claude, Gemini or OpenAI key in AI settings.");
  const msgs=(Array.isArray(messages)?messages:[]).slice(-12).map(m=>({role:m.role==="assistant"?"assistant":"user", content:String(m.content||"").slice(0,60000)}));
  const ctrl=new AbortController(); const timer=setTimeout(()=>ctrl.abort(),300000);
  try{
    if(provider==="anthropic"){
      const body={model, max_tokens:2000, system:String(system||""), messages:msgs.slice()};
      if(web) body.tools=[{type:"web_search_20250305", name:"web_search", max_uses:3}];
      // direct browser access must be allowed explicitly by this header (the key stays in this browser)
      const H={"x-api-key":key, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true"};
      let j, blocks=[];
      for(let turn=0; turn<4; turn++){
        j=await postJSON("https://api.anthropic.com/v1/messages", H, body, ctrl.signal).catch(err=>{ throw /web search is not enabled/i.test(err.message)?new Error("Web search is turned off for your Anthropic organization (Claude Console → Privacy settings). Untick “Web search” or ask your administrator."):err; });
        blocks=blocks.concat(j.content||[]);
        if(j.stop_reason!=="pause_turn") break;
        body.messages=[...body.messages, {role:"assistant", content:j.content}];
      }
      const texts=blocks.filter(b=>b.type==="text"); const out=[], seen=new Set();
      for(const b of texts) for(const ci of (b.citations||[])) if(ci.url && !seen.has(ci.url)){ seen.add(ci.url); out.push({url:ci.url, title:ci.title||ci.url}); }
      const queries=blocks.filter(b=>b.type==="server_tool_use" && b.name==="web_search").map(b=>b.input?.query).filter(Boolean);
      let last=-1; blocks.forEach((b,i)=>{ if(b.type==="server_tool_use"||b.type==="web_search_tool_result") last=i; });
      const answer=blocks.slice(last+1).filter(b=>b.type==="text").map(b=>b.text).join("").trim();
      return {text:answer||texts.map(b=>b.text).join("").trim(), model:j.model||model, web:out, queries};
    }
    if(provider==="gemini"){
      if(!/^[\w.\-]+$/.test(model)) throw new Error("Invalid Gemini model name.");
      const body={systemInstruction:{parts:[{text:String(system||"")}]},
        contents:msgs.map(m=>({role:m.role==="assistant"?"model":"user", parts:[{text:m.content}]})),
        generationConfig:{maxOutputTokens:4096, temperature:0.3}};
      if(web) body.tools=[{google_search:{}}];
      const j=await postJSON(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {"x-goog-api-key":key}, body, ctrl.signal);
      const cand=(j.candidates||[])[0];
      const text=(cand?.content?.parts||[]).filter(p=>typeof p.text==="string" && !p.thought).map(p=>p.text).join("").trim();
      if(!text) throw new Error(j?.promptFeedback?.blockReason?`Gemini blocked the request (${j.promptFeedback.blockReason}).`:`Gemini returned no text${cand?.finishReason?` (${cand.finishReason})`:""}.`);
      const g=cand?.groundingMetadata||{};
      return {text, model:j.modelVersion||model, web:(g.groundingChunks||[]).map(x=>x.web).filter(w=>w&&w.uri).map(w=>({url:w.uri, title:w.title||w.uri})),
        queries:g.webSearchQueries||[], searchHtml:g.searchEntryPoint?.renderedContent||""};
    }
    // OpenAI Responses API
    const body={model, instructions:String(system||""), input:msgs, max_output_tokens:4096};
    if(web) body.tools=[{type:"web_search"}];
    const j=await postJSON("https://api.openai.com/v1/responses", {authorization:"Bearer "+key}, body, ctrl.signal);
    const outItems=Array.isArray(j.output)?j.output:[];
    const parts=outItems.filter(o=>o.type==="message").flatMap(o=>o.content||[]).filter(x=>x.type==="output_text");
    const text=parts.map(x=>x.text).join("").trim();
    if(!text) throw new Error(j.status==="incomplete"?`OpenAI stopped early (${j.incomplete_details?.reason||"incomplete"}).`:"OpenAI returned no text.");
    const out=[], seen=new Set();
    for(const x of parts) for(const a of (x.annotations||[])) if(a.type==="url_citation" && a.url && !seen.has(a.url)){ seen.add(a.url); out.push({url:a.url, title:a.title||a.url}); }
    const queries=outItems.filter(o=>o.type==="web_search_call").flatMap(o=>o.action?.queries||(o.action?.query?[o.action.query]:[]));
    return {text, model:j.model||model, web:out, queries};
  }catch(err){
    throw new Error(err.name==="AbortError"?"The AI service did not answer within 5 minutes.":err.message);
  }finally{ clearTimeout(timer); }
}
window.pamlWebAI={getConfig, setConfig, ask};
})();
