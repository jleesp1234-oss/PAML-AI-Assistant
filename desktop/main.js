// PAML AI Assistant desktop shell (Electron). The interface is index.html; PAML runs as native executables (bin/),
// started here and fed through IPC. The WebAssembly engine in the page is the fallback when they are missing.
const { app, BrowserWindow, Menu, shell, dialog, ipcMain, net, protocol, powerSaveBlocker, Notification, session, safeStorage } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");
const fs = require("fs");
const { spawn, execFile } = require("child_process");
const os = require("os");

const APP_NAME = "PAML AI Assistant";
const ROOT = __dirname;
const ICON = path.join(ROOT, "icon.png");
app.setName(APP_NAME);
// first start after the rename from "OmegaTime" (1.0.0 pre-release): take over its run history and settings
try {
  const nu = app.getPath("userData"), old = path.join(app.getPath("appData"), "OmegaTime");
  if (fs.existsSync(old) && !fs.existsSync(path.join(nu, "IndexedDB")))
    fs.cpSync(old, nu, { recursive: true, force: false, filter: s => !/Singleton|lockfile|Crashpad|GPUCache|Code Cache/i.test(path.basename(s)) });
} catch (_) {}
if (process.platform === "win32") app.setAppUserModelId("org.pamlaiassistant.app");

// app://studio/… serves the files of this folder (a secure origin, so IndexedDB, workers and WebAssembly behave as on the web)
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) { app.quit(); }
let win = null;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1380, height: 920, minWidth: 900, minHeight: 600, title: APP_NAME, icon: ICON, show: false,
    backgroundColor: "#f3f5f7",
    webPreferences: { preload: path.join(ROOT, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  win.once("ready-to-show", () => win.show());
  // Windows / Linux: no menu bar (the window looks like the web version); a few keys are handled here instead
  if (process.platform !== "darwin") {
    win.removeMenu();
    win.webContents.on("before-input-event", (e, i) => {
      if (i.type !== "keyDown" || !(i.control || i.meta)) return;
      const wc = win.webContents, k = i.key;
      if (k === "=" || k === "+") { wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 4)); e.preventDefault(); }
      else if (k === "-" || k === "_") { wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3)); e.preventDefault(); }
      else if (k === "0") { wc.setZoomLevel(0); e.preventDefault(); }
      else if (i.shift && (k === "I" || k === "i")) { wc.toggleDevTools(); e.preventDefault(); }   // for troubleshooting
    });
  }
  win.loadURL("app://studio/index.html");

  // links to other sites open in the default browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("app://studio/")) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });

  // closing while runs are active: the page asks (beforeunload); confirm here
  win.webContents.on("will-prevent-unload", (e) => {
    const r = dialog.showMessageBoxSync(win, { type: "warning", buttons: ["Keep running", "Quit anyway"], defaultId: 0, cancelId: 0,
      title: APP_NAME, message: "PAML runs are still in progress.", detail: "Quitting stops them. Finished runs are kept in the run history." });
    if (r === 1) e.preventDefault();   // preventDefault here ignores the page's beforeunload and closes
  });
  win.on("closed", () => { win = null; });
}

// downloads (Save TSV / ZIP / SVG …) ask where to save
function setupDownloads(ses) {
  ses.on("will-download", (_e, item) => {
    item.setSaveDialogOptions({ title: "Save", defaultPath: path.join(app.getPath("documents"), item.getFilename()) });
  });
}

// ---- native PAML: codeml, baseml, mcmctree (mcmctree calls baseml/codeml itself for usedata = 3)
const BIN = path.join(ROOT, "bin");
const EXE = prog => path.join(BIN, process.platform === "win32" ? prog + ".exe" : prog);
const PROGS = ["codeml", "baseml", "mcmctree"];
const RUNS = new Map();   // id -> child process
// Start-up check, once per session: each program is started with a control file that does not exist and must answer
// with PAML's "error when opening file" message. If a program is missing, cannot start (macOS Gatekeeper, antivirus,
// wrong architecture) or is killed, the page uses the WebAssembly engine instead, which gives the same results.
let NATIVE_OK = null;
let NATIVE_WHY = "";   // why the start-up check failed (shown in the page)
function nativeCheck() {
  if (NATIVE_OK) return NATIVE_OK;
  NATIVE_OK = (async () => {
    const miss = PROGS.find(p => !fs.existsSync(EXE(p)));
    if (miss) { NATIVE_WHY = `${path.basename(EXE(miss))} is missing (removed or quarantined by an antivirus program?)`; return false; }
    const dir = fs.mkdtempSync(path.join(app.getPath("temp"), "pamlai-check-"));
    try {
      for (const p of PROGS) {
        const why = await new Promise(res => {
          let out = "", c;
          try { c = spawn(EXE(p), ["__selftest__.ctl"], { cwd: dir, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }); }
          catch (err) { return res(`could not be started (${err.code || err.message})`); }
          const add = b => { out += b.toString("latin1"); };
          c.stdout.on("data", add); c.stderr.on("data", add);
          const t = setTimeout(() => { try { c.kill("SIGKILL"); } catch (_) {} res("did not answer within 20 s"); }, 20000);
          c.on("error", (err) => { clearTimeout(t); res(`could not be started (${err.code || err.message})`); });
          c.on("close", (code, sig) => { clearTimeout(t); res(!sig && out.includes("__selftest__.ctl") ? "" : sig ? `was stopped (${sig})` : `ended without PAML's answer (exit code ${code})`); });
        });
        if (why) { NATIVE_WHY = `${path.basename(EXE(p))} ${why}`; console.warn(`native ${NATIVE_WHY}; the WebAssembly engine is used`); return false; }
      }
      return true;
    } finally { fs.rm(dir, { recursive: true, force: true }, () => {}); }
  })();
  return NATIVE_OK;
}
ipcMain.handle("paml-available", () => nativeCheck());
// why the native programs are not used, where they are, and a fresh check after the user fixed it
ipcMain.handle("paml-native-status", async () => ({ ok: await nativeCheck(), why: NATIVE_WHY, bin: BIN, platform: process.platform }));
ipcMain.handle("paml-native-recheck", async () => { NATIVE_OK = null; NATIVE_WHY = ""; return { ok: await nativeCheck(), why: NATIVE_WHY }; });
ipcMain.handle("paml-run", (e, { id, prog, ctlName, files }) => new Promise((resolve) => {
  if (!PROGS.includes(prog)) return resolve({ code: null, err: "unknown program" });
  const safe = n => path.basename(String(n));
  // codeml control files written by the app refer to inputs as ../../name (one folder per run inside out/), so the
  // inputs are written both to the run folder and two levels up
  const base = fs.mkdtempSync(path.join(app.getPath("temp"), "pamlai-"));
  const cwd = path.join(base, "out", "run");
  fs.mkdirSync(cwd, { recursive: true });
  const inputs = new Set();
  for (const [name, text] of Object.entries(files || {})) {
    const n = safe(name); inputs.add(n);
    fs.writeFileSync(path.join(cwd, n), text); fs.writeFileSync(path.join(base, n), text);
  }
  // mcmctree runs "baseml tmp0001.ctl" / "codeml tmp0001.ctl": the Windows mcmctree.exe starts the programs next to
  // itself directly (desktop/win_spawn.c); on macOS and Linux the shell finds them through PATH. Nothing is copied to
  // or run from the temporary folder (antivirus programs such as AhnLab V3 flag that).
  const env = { ...process.env, PATH: BIN + path.delimiter + (process.env.PATH || "") };
  let child;
  try {
    child = spawn(EXE(prog), [safe(ctlName)], { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
  } catch (err) { fs.rmSync(base, { recursive: true, force: true }); return resolve({ code: null, err: err.message }); }
  RUNS.set(id, child);
  const send = buf => { if (!e.sender.isDestroyed()) e.sender.send("paml-out", id, buf.toString("latin1")); };
  child.stdout.on("data", send); child.stderr.on("data", send);
  let done = false;
  const finish = (code, err) => {
    if (done) return; done = true; RUNS.delete(id);
    const out = {};
    try {
      for (const f of fs.readdirSync(cwd)) {
        if (inputs.has(f)) continue;
        const fp = path.join(cwd, f);
        if (fs.statSync(fp).isFile()) out[f] = fs.readFileSync(fp, "latin1").replace(/\r\n/g, "\n");
      }
    } catch (_) {}
    fs.rm(base, { recursive: true, force: true }, () => {});
    resolve({ code, err, files: out });
  };
  child.on("error", err => finish(null, `${prog} could not be started: ${err.message}`));
  child.on("close", (code, signal) => finish(code, signal && !child.killedByUser ? `${prog} stopped (${signal})` : null));
}));
ipcMain.on("paml-cancel", (_e, id) => {
  const c = RUNS.get(id); if (!c) return; c.killedByUser = true;
  try {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-c.pid, "SIGKILL");
  } catch (_) { try { c.kill("SIGKILL"); } catch (_) {} }
});
app.on("before-quit", () => { for (const id of RUNS.keys()) ipcMain.emit("paml-cancel", null, id); });

// ---- AI assistant (optional): local Gemma 4 built into the app (llama.cpp), local Ollama, or the user's own API key
// (Anthropic, Google Gemini, OpenAI, other OpenAI-compatible servers).
// Keys are kept encrypted in the user profile (one per provider); only text is sent.
const PROVIDERS = ["anthropic", "gemini", "openai", "compat", "ollama", "builtin"];   // compat: other OpenAI-compatible servers (base URL)
const DEFAULT_MODEL = { anthropic: "claude-sonnet-5-5", gemini: "gemini-3.8-flash", openai: "gpt-6.1-sol", compat: "", ollama: "", builtin: "e2b" };
const AI_FILE = () => path.join(app.getPath("userData"), "ai.json");
function aiLoad() {
  let c; try { c = JSON.parse(fs.readFileSync(AI_FILE(), "utf8")); } catch (_) { c = {}; }
  if (!c.p) {   // settings of 1.0.0 (one key for all providers)
    const prov = PROVIDERS.includes(c.provider) ? c.provider : "anthropic";
    c = { provider: prov, p: { [prov]: { model: c.model || "", baseUrl: c.baseUrl || "", key: c.key, enc: c.enc } } };
  }
  for (const k of PROVIDERS) c.p[k] = c.p[k] || {};
  // earlier "OpenAI-compatible" settings with a base URL of another server belong to "compat" now
  if (c.p.openai.baseUrl && !/api\.openai\.com/i.test(c.p.openai.baseUrl)) { c.p.compat = c.p.openai; c.p.openai = {}; if (c.provider === "openai") c.provider = "compat"; }
  if (!PROVIDERS.includes(c.provider)) c.provider = "anthropic";
  return c;
}
function aiSave(c) { fs.writeFileSync(AI_FILE(), JSON.stringify(c)); }
function aiKey(e) {
  if (!e || !e.key) return "";
  try { return e.enc ? safeStorage.decryptString(Buffer.from(e.key, "base64")) : Buffer.from(e.key, "base64").toString("utf8"); } catch (_) { return ""; }
}
ipcMain.handle("ai-config-get", () => {
  const c = aiLoad(); const cur = c.p[c.provider];
  const all = Object.fromEntries(PROVIDERS.map(k => [k, { model: c.p[k].model || "", baseUrl: c.p[k].baseUrl || "", hasKey: !!c.p[k].key }]));
  return { provider: c.provider, model: cur.model || "", baseUrl: cur.baseUrl || "", hasKey: !!cur.key, all, defaults: DEFAULT_MODEL };
});
ipcMain.handle("ai-config-set", (_e, n) => {
  const c = aiLoad();
  if (n.provider) c.provider = PROVIDERS.includes(String(n.provider)) ? String(n.provider) : "anthropic";
  const e = c.p[c.provider];
  if (n.model != null) e.model = String(n.model).trim().slice(0, 120);
  if (c.provider === "builtin" && n.model != null && n.model !== "custom") { delete e.file; if (typeof llmStop === "function") llmStop(); }
  if (n.baseUrl != null) e.baseUrl = String(n.baseUrl).trim().slice(0, 300);
  if (typeof n.apiKey === "string") {
    const k = n.apiKey.trim();
    if (!k) { delete e.key; delete e.enc; }
    else if (safeStorage.isEncryptionAvailable()) { e.key = safeStorage.encryptString(k).toString("base64"); e.enc = true; }
    else { e.key = Buffer.from(k, "utf8").toString("base64"); e.enc = false; }
  }
  aiSave(c); return true;
});
// web search (optional, Claude and Gemini only): the model decides per question whether to search
const WEB_PROVIDERS = ["anthropic", "gemini", "openai"];
ipcMain.handle("ai-ask", async (_e, { system, messages, web }) => {
  const c = aiLoad(); const provider = c.provider; const e = c.p[provider]; const key = aiKey(e);
  const model = e.model || DEFAULT_MODEL[provider];
  const useWeb = !!web && WEB_PROVIDERS.includes(provider);
  const msgs = (Array.isArray(messages) ? messages : []).slice(-12).map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 60000) }));
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 300000);
  try {
    if (provider === "anthropic") {
      if (!key) throw new Error("No API key. Add your Anthropic API key in AI settings.");
      const body = { model, max_tokens: 2000, system: String(system || ""), messages: msgs.slice() };
      if (useWeb) body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }];
      let j, blocks = [];
      for (let turn = 0; turn < 4; turn++) {   // a long search turn can stop with "pause_turn": send it back unchanged to continue
        const r = await net.fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: ctrl.signal,
          headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(body) });
        j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(/web search is not enabled/i.test(j?.error?.message || "") ? "Web search is turned off for your Anthropic organization (Claude Console → Privacy settings). Untick “Web search” or ask your administrator." : (j?.error?.message || `HTTP ${r.status}`));
        blocks = blocks.concat(j.content || []);
        if (j.stop_reason !== "pause_turn") break;
        body.messages = [...body.messages, { role: "assistant", content: j.content }];
      }
      const texts = blocks.filter(b => b.type === "text");
      const web = []; const seen = new Set();
      for (const b of texts) for (const ci of (b.citations || [])) if (ci.url && !seen.has(ci.url)) { seen.add(ci.url); web.push({ url: ci.url, title: ci.title || ci.url }); }
      const queries = blocks.filter(b => b.type === "server_tool_use" && b.name === "web_search").map(b => b.input?.query).filter(Boolean);
      // with web search the answer comes as several text blocks after the last search; earlier text is Claude's note that it will search
      let last = -1; blocks.forEach((b, i) => { if (b.type === "server_tool_use" || b.type === "web_search_tool_result") last = i; });
      const answer = blocks.slice(last + 1).filter(b => b.type === "text").map(b => b.text).join("").trim();
      return { text: answer || texts.map(b => b.text).join("").trim(), model: j.model || model, web, queries };
    }
    if (provider === "gemini") {   // Google Gemini API (generateContent); key from Google AI Studio
      if (!key) throw new Error("No API key. Add your Gemini API key (Google AI Studio) in AI settings.");
      if (!/^[\w.\-]+$/.test(model)) throw new Error("Invalid Gemini model name.");
      const body = { systemInstruction: { parts: [{ text: String(system || "") }] },
        contents: msgs.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: 4096, temperature: 0.3 } };   // room for the model's internal reasoning tokens
      if (useWeb) body.tools = [{ google_search: {} }];   // Grounding with Google Search
      const r = await net.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", signal: ctrl.signal,
        headers: { "x-goog-api-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`);
      const cand = (j.candidates || [])[0];
      const text = (cand?.content?.parts || []).filter(p => typeof p.text === "string" && !p.thought).map(p => p.text).join("").trim();
      if (!text) throw new Error(j?.promptFeedback?.blockReason ? `Gemini blocked the request (${j.promptFeedback.blockReason}).` : `Gemini returned no text${cand?.finishReason ? ` (${cand.finishReason})` : ""}.`);
      const g = cand?.groundingMetadata || {};
      const web = (g.groundingChunks || []).map(ch => ch.web).filter(w => w && w.uri).map(w => ({ url: w.uri, title: w.title || w.uri }));
      // Google requires the search suggestions to be shown with grounded answers (Gemini API terms)
      return { text, model: j.modelVersion || model, web, queries: g.webSearchQueries || [], searchHtml: g.searchEntryPoint?.renderedContent || "" };
    }
    if (provider === "builtin") {   // Gemma 4 on this computer through the bundled llama.cpp server
      const eng = await llmEnsure(e);
      const r = await net.fetch(eng.base + "/v1/chat/completions", { method: "POST", signal: ctrl.signal,
        headers: { "content-type": "application/json", authorization: "Bearer " + eng.key },
        body: JSON.stringify({ messages: [{ role: "system", content: String(system || "") }, ...msgs], max_tokens: 1500, temperature: 0.3,
          chat_template_kwargs: { enable_thinking: false } }) });
      const j = await r.json().catch(() => ({}));
      llmTouch();
      if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`);
      const text = String(j?.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (!text) throw new Error("The local model returned no text.");
      return { text, model: eng.label };
    }
    if (provider === "ollama") {   // local Ollama, native API (lets us set a context window large enough for the reference excerpts)
      if (!e.model) throw new Error("Choose a model in AI settings (Set up free local AI).");
      const base = (e.baseUrl || OLLAMA).replace(/\/+$/, "");
      const r = await net.fetch(base + "/api/chat", { method: "POST", signal: ctrl.signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: e.model, stream: false, messages: [{ role: "system", content: String(system || "") }, ...msgs], options: { num_ctx: 8192, temperature: 0.3 } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
      return { text: String(j?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim(), model: j.model || e.model };
    }
    if (provider === "openai") {   // OpenAI Responses API (key only)
      if (!key) throw new Error("No API key. Add your OpenAI API key in AI settings.");
      const body = { model, instructions: String(system || ""), input: msgs.map(m => ({ role: m.role, content: m.content })), max_output_tokens: 4096 };
      if (useWeb) body.tools = [{ type: "web_search" }];
      const r = await net.fetch("https://api.openai.com/v1/responses", { method: "POST", signal: ctrl.signal,
        headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`);
      const out = Array.isArray(j.output) ? j.output : [];
      const parts = out.filter(o => o.type === "message").flatMap(o => o.content || []).filter(x => x.type === "output_text");
      const text = parts.map(x => x.text).join("").trim();
      if (!text) throw new Error(j.status === "incomplete" ? `OpenAI stopped early (${j.incomplete_details?.reason || "incomplete"}).` : "OpenAI returned no text.");
      const web = []; const seen = new Set();
      for (const x of parts) for (const a of (x.annotations || [])) if (a.type === "url_citation" && a.url && !seen.has(a.url)) { seen.add(a.url); web.push({ url: a.url, title: a.title || a.url }); }
      const queries = out.filter(o => o.type === "web_search_call").flatMap(o => o.action?.queries || (o.action?.query ? [o.action.query] : []));
      return { text, model: j.model || model, web, queries };
    }
    // other OpenAI-compatible servers (chat completions; e.g. LM Studio, or a hosted service) at a base URL
    const base = (e.baseUrl || "").replace(/\/+$/, "");
    if (!base) throw new Error("Enter the server address (base URL) in AI settings.");
    if (!/^https?:\/\//i.test(base)) throw new Error("The base URL must start with http:// or https://");
    if (!e.model) throw new Error("Enter the model name in AI settings (as listed by your provider).");
    const headers = { "content-type": "application/json" }; if (key) headers.authorization = "Bearer " + key;
    const r = await net.fetch(base + "/chat/completions", { method: "POST", signal: ctrl.signal, headers,
      body: JSON.stringify({ model: e.model, max_tokens: 1500, messages: [{ role: "system", content: String(system || "") }, ...msgs] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`);
    return { text: String(j?.choices?.[0]?.message?.content || "").trim(), model: j.model || e.model };
  } catch (err) {
    throw new Error(err.name === "AbortError" ? "The AI service did not answer within 5 minutes." : /ECONNREFUSED|ERR_CONNECTION_REFUSED/.test(String(err.message)) ? (provider === "ollama" ? "Could not connect to Ollama. Check that it is running." : provider === "builtin" ? "The local AI engine stopped. Ask again to restart it." : "Could not connect to the AI server.") : err.message);
  } finally { clearTimeout(timer); }
});

// ---- built-in local AI: llama.cpp's llama-server (MIT, bundled in bin/llama) runs a Gemma 4 model (Apache 2.0).
// The model is not bundled: it is downloaded once from Hugging Face after the user agrees, checked against the SHA-256
// that Hugging Face lists for the file, and kept in the user data folder. The server listens on 127.0.0.1 only, with a
// random key per session, and is stopped after 20 minutes without questions (or when the app quits) to free memory.
const LLAMA_DIR = path.join(BIN, "llama");
const LLAMA_EXE = path.join(LLAMA_DIR, process.platform === "win32" ? "llama-server.exe" : "llama-server");
const MODELS_DIR = () => path.join(app.getPath("userData"), "models");
const BUILTIN = {
  e2b: { name: "Gemma 4 E2B", repo: "ggml-org/gemma-4-E2B-it-GGUF", approx: "about 2.8 GB", ram: 8 },
  e4b: { name: "Gemma 4 E4B", repo: "ggml-org/gemma-4-E4B-it-GGUF", approx: "about 4.6 GB", ram: 16 } };
// HF_ENDPOINT (the Hugging Face tools' variable) points downloads at a mirror, e.g. where huggingface.co is blocked
const HF = String(process.env.HF_ENDPOINT || "https://huggingface.co").replace(/\/+$/, "");
const isQ4 = f => /^gemma-4-[\w-]+-it-Q4_0\.gguf$/i.test(f);   // the 4-bit text model (not the mtp- drafter or mmproj- vision files)
function modelPath(id) {   // the downloaded file, if any
  const d = path.join(MODELS_DIR(), id); try { const f = fs.readdirSync(d).find(isQ4); return f ? path.join(d, f) : null; } catch (_) { return null; }
}
function isGGUF(file) { try { const fd = fs.openSync(file, "r"); const b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); return b.toString("latin1") === "GGUF"; } catch (_) { return false; } }
let LLM = null;            // { proc, base, key, file, label, ready }
let llmIdle = null, llmDl = null;
function llmTouch() { clearTimeout(llmIdle); llmIdle = setTimeout(llmStop, 20 * 60 * 1000); }
function llmStop() {
  clearTimeout(llmIdle); const L = LLM; LLM = null; if (!L || !L.proc) return;
  try { if (process.platform === "win32") spawn("taskkill", ["/pid", String(L.proc.pid), "/T", "/F"], { windowsHide: true }); else L.proc.kill("SIGTERM"); } catch (_) {}
}
app.on("before-quit", llmStop);
const freePort = () => new Promise((res, rej) => { const srv = require("net").createServer(); srv.unref(); srv.on("error", rej);
  srv.listen(0, "127.0.0.1", () => { const p = srv.address().port; srv.close(() => res(p)); }); });
function llmFile(e) {   // the configured model file: a downloaded Gemma 4, or a .gguf file the user chose
  if (e.model === "custom") return e.file && fs.existsSync(e.file) ? { file: e.file, label: path.basename(e.file) } : null;
  const id = BUILTIN[e.model] ? e.model : "e2b"; const f = modelPath(id); return f ? { file: f, label: BUILTIN[id].name + " (local)" } : null;
}
async function llmEnsure(e) {
  if (!fs.existsSync(LLAMA_EXE)) throw new Error("The local AI engine is not part of this build. Use “Set up free local AI” with Ollama, or an API key.");
  const m = llmFile(e); if (!m) throw new Error("No local model yet. Use “Set up free local AI” to download Gemma 4.");
  if (LLM && LLM.file === m.file && LLM.ready) { llmTouch(); return LLM; }
  if (LLM && LLM.file === m.file && LLM.starting) return LLM.starting;
  llmStop();
  const port = await freePort(); const key = require("crypto").randomBytes(24).toString("hex");
  const args = ["-m", m.file, "--host", "127.0.0.1", "--port", String(port), "--api-key", key, "-c", "8192", "-np", "1",
    "--no-webui", "--reasoning", "off", "--offline", "--log-disable"];
  const proc = spawn(LLAMA_EXE, args, { cwd: LLAMA_DIR, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  let errTail = ""; proc.stderr.on("data", d => { errTail = (errTail + d).slice(-2000); });
  const L = LLM = { proc, base: `http://127.0.0.1:${port}`, key, file: m.file, label: m.label, ready: false };
  L.starting = (async () => {
    let exited = null; proc.on("exit", c => { exited = c; if (LLM === L) LLM = null; });
    proc.on("error", err => { exited = err.message; });
    for (let i = 0; i < 600; i++) {   // loading a model takes a few seconds to a minute (first start after boot: disk cache)
      if (exited !== null) throw new Error("The local AI engine could not start" + (errTail ? ": " + errTail.trim().split(/\r?\n/).slice(-2).join(" ") : "."));
      try { const r = await net.fetch(L.base + "/health"); if (r.ok) { L.ready = true; L.starting = null; llmTouch(); return L; } } catch (_) {}
      await new Promise(r => setTimeout(r, 500));
    }
    llmStop(); throw new Error("The local AI engine did not start within 5 minutes.");
  })();
  return L.starting;
}
ipcMain.handle("llm-status", () => {
  const c = aiLoad(); const e = c.p.builtin || {};
  return { engine: fs.existsSync(LLAMA_EXE), running: !!(LLM && LLM.ready), model: e.model || "", file: e.model === "custom" ? e.file || "" : "",
    models: Object.fromEntries(Object.entries(BUILTIN).map(([id, b]) => { const f = modelPath(id); let size = 0; try { size = f ? fs.statSync(f).size : 0; } catch (_) {}
      return [id, { name: b.name, approx: b.approx, ram: b.ram, repo: b.repo, downloaded: !!f, size }]; })),
    dir: MODELS_DIR() };
});
ipcMain.handle("llm-cancel", () => { if (llmDl) llmDl.abort(); return true; });
ipcMain.handle("llm-download", async (e, id) => {
  const b = BUILTIN[id]; if (!b) throw new Error("unknown model");
  if (modelPath(id)) return { ok: true, already: true };
  // the file list (with the SHA-256 and size of each file) comes from the Hugging Face API
  const api = `${HF}/api/models/${b.repo}/tree/main`;
  const lr = await net.fetch(api); if (!lr.ok) throw new Error(`Could not reach Hugging Face (HTTP ${lr.status}). Check the internet connection, or choose a model file you already have.`);
  const list = await lr.json(); const ent = (Array.isArray(list) ? list : []).find(x => x && x.type === "file" && isQ4(x.path));
  if (!ent || !ent.lfs || !/^[0-9a-f]{64}$/.test(ent.lfs.oid || "")) throw new Error("The model file was not found on Hugging Face (" + b.repo + ").");
  const size = +ent.lfs.size || +ent.size || 0, sha = ent.lfs.oid;
  let freeOK = true; try { const st = fs.statfsSync ? fs.statfsSync(app.getPath("userData")) : null; if (st && st.bavail * st.bsize < size * 1.05) freeOK = false; } catch (_) {}
  if (!freeOK) throw new Error(`Not enough free disk space: the model needs ${gb(size)}.`);
  const url = `${HF}/${b.repo}/resolve/main/${encodeURIComponent(ent.path)}`;
  const yes = await confirmBox({ buttons: ["Download", "Cancel"], message: `Download the AI model ${b.name}?`,
    detail: `• Download: ${gb(size)} from Hugging Face (${HF.replace(/^https?:\/\//, "")}/${b.repo}, the llama.cpp team's conversion of Google's Gemma 4)\n` +
      `• Stored in ${path.join(MODELS_DIR(), id)} and used offline from then on\n• Needs at least ${b.ram} GB of memory to run smoothly\n\n` +
      `Gemma 4 is published by Google under the Apache 2.0 license. The download is checked against the SHA-256 checksum Hugging Face lists for the file. You can delete it later in the AI set-up.` });
  if (!yes) return { cancelled: true };
  const dir = path.join(MODELS_DIR(), id); fs.mkdirSync(dir, { recursive: true });
  const part = path.join(dir, ent.path + ".part");
  const hash = require("crypto").createHash("sha256");
  let have = 0; try { have = fs.statSync(part).size; } catch (_) {}
  if (have > size) { fs.rmSync(part, { force: true }); have = 0; }
  if (have) {   // resume: hash what is already there first
    aiProgress(e, { phase: "verify", done: 0, total: have });
    await new Promise((res, rej) => fs.createReadStream(part).on("data", d => hash.update(d)).on("end", res).on("error", rej));
  }
  llmDl = new AbortController();
  try {
    const r = await net.fetch(url, { signal: llmDl.signal, headers: have ? { range: `bytes=${have}-` } : {} });
    if (!r.ok || !r.body) throw new Error("Download failed (HTTP " + r.status + ")");
    if (have && r.status !== 206) { fs.rmSync(part, { force: true }); throw new Error("The server did not resume the download; press Download again to start over."); }
    const out = fs.createWriteStream(part, { flags: have ? "a" : "w" }); let done = have, last = 0;
    const reader = r.body.getReader();
    try {
      for (;;) { const { value, done: end } = await reader.read(); if (end) break; const buf = Buffer.from(value); hash.update(buf);
        if (!out.write(buf)) await new Promise(res => out.once("drain", res)); done += buf.length;
        if (Date.now() - last > 300) { last = Date.now(); aiProgress(e, { phase: "model", done, total: size }); } }
    } finally { await new Promise(res => out.end(res)); }
    aiProgress(e, { phase: "model", done, total: size });
    if (done !== size) throw new Error("The download was interrupted; press Download again to continue where it stopped.");
    if (hash.digest("hex") !== sha) { fs.rmSync(part, { force: true }); throw new Error("The downloaded file did not match its checksum and was deleted. Please try again."); }
    fs.renameSync(part, path.join(dir, ent.path));
    return { ok: true };
  } catch (err) {
    if (err.name === "AbortError") return { cancelled: true, partial: true };
    throw err;
  } finally { llmDl = null; }
});
ipcMain.handle("llm-import", async () => {   // a .gguf file the user already has (e.g. copied from another computer, or a lab without internet)
  const r = await dialog.showOpenDialog(win, { title: "Choose a model file (.gguf)", properties: ["openFile"], filters: [{ name: "GGUF model", extensions: ["gguf"] }] });
  if (r.canceled || !r.filePaths[0]) return { cancelled: true };
  const f = r.filePaths[0];
  if (!isGGUF(f)) throw new Error("This is not a GGUF model file.");
  if (/^(mmproj|mtp)-/i.test(path.basename(f))) throw new Error("This is a helper file (vision projector or drafter), not the model itself. Choose the main .gguf file.");
  const c = aiLoad(); c.p.builtin = { ...(c.p.builtin || {}), model: "custom", file: f }; aiSave(c); llmStop();
  return { ok: true, file: f };
});
ipcMain.handle("llm-delete", async (_e, id) => {
  if (!BUILTIN[id]) throw new Error("unknown model");
  const yes = await confirmBox({ buttons: ["Delete", "Cancel"], message: `Delete the downloaded ${BUILTIN[id].name}?`, detail: "It can be downloaded again at any time." });
  if (!yes) return { cancelled: true };
  if (LLM && LLM.file && LLM.file.startsWith(path.join(MODELS_DIR(), id))) llmStop();
  fs.rmSync(path.join(MODELS_DIR(), id), { recursive: true, force: true }); return { ok: true };
});
ipcMain.handle("llm-start", async () => { const c = aiLoad(); const t0 = Date.now(); await llmEnsure(c.p.builtin || {}); return { ok: true, sec: Math.round((Date.now() - t0) / 1000) }; });
ipcMain.handle("llm-stop", () => { llmStop(); return true; });

// ---- free local AI: detect / install Ollama, pick a model for this computer, download it
const OLLAMA = "http://127.0.0.1:11434";
const aiProgress = (e, d) => { if (!e.sender.isDestroyed()) e.sender.send("ai-progress", d); };
async function ollamaGet(p) { const r = await net.fetch(OLLAMA + p); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
const MAC_OLLAMA = ["/Applications/Ollama.app", path.join(os.homedir(), "Applications", "Ollama.app")];
function ollamaExe() {
  const cands = process.platform === "win32"
    ? [path.join(process.env.LOCALAPPDATA || "", "Programs", "Ollama", "ollama.exe"), path.join(os.homedir(), "AppData", "Local", "Programs", "Ollama", "ollama.exe")]
    : ["/usr/local/bin/ollama", "/usr/bin/ollama", "/opt/homebrew/bin/ollama", ...MAC_OLLAMA.map(a => path.join(a, "Contents", "Resources", "ollama"))];
  return cands.find(p => { try { return fs.existsSync(p); } catch (_) { return false; } }) || null;
}
const macApp = () => MAC_OLLAMA.find(a => fs.existsSync(a)) || null;
// Ollama for macOS needs macOS 14 Sonoma or later (Darwin 23)
const macTooOld = () => process.platform === "darwin" && parseInt(os.release(), 10) < 23;
ipcMain.handle("sys-info", () => new Promise(resolve => {
  const info = { ramGB: Math.round(os.totalmem() / 2 ** 30 * 10) / 10, cpus: os.cpus().length, platform: process.platform, arch: process.arch, gpus: [], macTooOld: macTooOld() };
  if (process.platform === "darwin") {   // Apple silicon: the GPU shares the main memory and Ollama uses it (Metal)
    if (process.arch === "arm64") info.gpus = [String(os.cpus()[0]?.model || "Apple silicon") + " (built-in GPU)"];
    return resolve(info);
  }
  if (process.platform !== "win32") return resolve(info);
  execFile("powershell.exe", ["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name"], { windowsHide: true, timeout: 8000 }, (err, out) => {
    if (!err) info.gpus = String(out).split(/\r?\n/).map(x => x.trim()).filter(Boolean); resolve(info); });
}));
ipcMain.handle("ollama-status", async () => {
  try { const v = await ollamaGet("/api/version"); const t = await ollamaGet("/api/tags").catch(() => ({ models: [] }));
    return { running: true, version: v.version, models: (t.models || []).map(m => m.name), exe: ollamaExe() }; }
  catch (_) { return { running: false, models: [], exe: ollamaExe() }; }
});
async function waitOllama(sec) { for (let i = 0; i < sec; i++) { try { await ollamaGet("/api/version"); return true; } catch (_) { await new Promise(r => setTimeout(r, 1000)); } } return false; }
function startOllama() {
  const a = process.platform === "darwin" && macApp();
  try {
    if (a) spawn("open", ["-a", a], { detached: true, stdio: "ignore" }).unref();   // the menu-bar app starts the server
    else { const exe = ollamaExe(); if (!exe) return false; spawn(exe, ["serve"], { detached: true, stdio: "ignore", windowsHide: true }).unref(); }
  } catch (_) { return false; }
  return true;
}
ipcMain.handle("ollama-start", async () => startOllama() && waitOllama(30));
const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, { timeout: 300000 }, (err, out, errOut) => err ? rej(new Error(String(errOut || err.message).trim())) : res(String(out))));
const gb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : Math.max(1, Math.round(n / 1e6)) + " MB";
async function confirmBox(o) {
  const r = await dialog.showMessageBox(win, { type: "question", title: APP_NAME, defaultId: 0, cancelId: 1, noLink: true, ...o });
  return r.response === 0;
}
async function download(e, url, file, phase, ask) {
  const ctrl = new AbortController();
  const r = await net.fetch(url, { signal: ctrl.signal });
  if (!r.ok || !r.body) throw new Error("Download failed (HTTP " + r.status + ")");
  const total = +r.headers.get("content-length") || 0;
  if (ask && !(await ask(total))) { ctrl.abort(); return false; }
  let done = 0; const out = fs.createWriteStream(file);
  const reader = r.body.getReader(); let last = 0;
  try {
    for (;;) { const { value, done: end } = await reader.read(); if (end) break; out.write(Buffer.from(value)); done += value.length;
      if (Date.now() - last > 300) { last = Date.now(); aiProgress(e, { phase, done, total }); } }
  } finally { await new Promise(res => out.end(res)); }
  if (total && done < total) throw new Error("The download was interrupted; please try again.");
  return true;
}
ipcMain.handle("ollama-install", async (e) => {
  const mac = process.platform === "darwin";
  if (!mac && process.platform !== "win32") { shell.openExternal("https://ollama.com/download"); return { manual: true }; }
  if (macTooOld()) return { tooOld: true };
  const url = mac ? "https://ollama.com/download/Ollama.dmg" : "https://ollama.com/download/OllamaSetup.exe";
  const file = path.join(app.getPath("temp"), mac ? "Ollama.dmg" : "OllamaSetup.exe");
  // the user confirms before anything is downloaded or installed (the size is known once the download has started)
  const ok = await download(e, url, file, "install-download", total => confirmBox({
    buttons: ["Download and install", "Cancel"],
    message: "Install Ollama on this computer?",
    detail: `Ollama is a free program (ollama.com) that runs AI models on this computer, so questions are answered without the internet or an account.\n\n` +
      `• Download: ${total ? gb(total) : "size unknown"} from ${url}\n` +
      (mac ? `• It is copied to ${fs.existsSync("/Applications") && (() => { try { fs.accessSync("/Applications", fs.constants.W_OK); return true; } catch (_) { return false; } })() ? "/Applications" : "~/Applications"} and started; it lives in the menu bar.\n`
           : `• The Ollama installer opens next (no administrator rights needed).\n`) +
      `• The AI model itself (3–8 GB) is downloaded separately, after a second confirmation.\n\nYou can uninstall Ollama at any time like any other program.` }));
  if (!ok) { try { fs.unlinkSync(file); } catch (_) {} return { cancelled: true }; }
  aiProgress(e, { phase: "installer", mac });
  try {
    if (mac) {
      // mount the disk image, copy Ollama.app to Applications (system-wide if writable, otherwise the user's own), start it
      const mnt = fs.mkdtempSync(path.join(app.getPath("temp"), "ollama-dmg-"));
      await run("hdiutil", ["attach", file, "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mnt]);
      let dest;
      try {
        const src = fs.readdirSync(mnt).find(n => /\.app$/i.test(n)); if (!src) throw new Error("Ollama.app was not found in the disk image");
        let dir = "/Applications"; try { fs.accessSync(dir, fs.constants.W_OK); } catch (_) { dir = path.join(os.homedir(), "Applications"); fs.mkdirSync(dir, { recursive: true }); }
        dest = path.join(dir, "Ollama.app");
        if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
        await run("ditto", [path.join(mnt, src), dest]);
      } finally { await run("hdiutil", ["detach", mnt, "-force"]).catch(() => {}); try { fs.rmdirSync(mnt); } catch (_) {} }
      spawn("open", ["-a", dest], { detached: true, stdio: "ignore" }).unref();
    } else {
      // the Ollama installer shows its own window; Ollama starts in the background afterwards
      await new Promise(res => { const p = spawn(file, [], { detached: false, windowsHide: false }); p.on("exit", res); p.on("error", res); });
    }
  } catch (err) {
    shell.openExternal("https://ollama.com/download");
    throw new Error("Automatic installation did not work (" + err.message + "). The Ollama download page opened in your browser instead.");
  } finally { try { fs.unlinkSync(file); } catch (_) {} }
  const up = await waitOllama(120) || (startOllama() && await waitOllama(30));
  return { ok: up };
});
// sizes of the models offered by the set-up assistant (Ollama library, default 4-bit versions)
const MODEL_INFO = { "gemma3:4b": { name: "Gemma 3 4B (Google)", size: "about 3.3 GB", ram: "8 GB" }, "gemma3:12b": { name: "Gemma 3 12B (Google)", size: "about 8.1 GB", ram: "16 GB" } };
ipcMain.handle("ollama-pull", async (e, model) => {
  if (!/^[\w.\-:/]+$/.test(String(model || ""))) throw new Error("invalid model name");
  const m = MODEL_INFO[model] || { name: model, size: "size unknown", ram: "?" };
  const yes = await confirmBox({ buttons: ["Download", "Cancel"], message: `Download the AI model ${m.name}?`,
    detail: `• Download: ${m.size} from ollama.com (Ollama model library)\n• Stored by Ollama in your user folder (.ollama/models) and used offline from then on\n• Needs at least ${m.ram} of memory to run smoothly\n\n` +
      `The model is published by Google under the Gemma terms of use (ai.google.dev/gemma/terms). You can delete it later with “ollama rm ${model}”.` });
  if (!yes) return { cancelled: true };
  const r = await net.fetch(OLLAMA + "/api/pull", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model, stream: true }) });
  if (!r.ok || !r.body) throw new Error("HTTP " + r.status);
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "", last = 0, status = "";
  for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      let j; try { j = JSON.parse(line); } catch (_) { continue; }
      if (j.error) throw new Error(j.error);
      status = j.status || status;
      if (Date.now() - last > 300 || j.status === "success") { last = Date.now(); aiProgress(e, { phase: "pull", status, done: j.completed || 0, total: j.total || 0 }); } } }
  if (status !== "success") throw new Error("The download did not finish (" + status + ")");
  return { ok: true };
});

let blocker = null;
ipcMain.on("keep-awake", (_e, on) => {
  if (on && blocker === null) blocker = powerSaveBlocker.start("prevent-app-suspension");
  if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
});
ipcMain.on("notify", (_e, title, body) => {
  if (win && !win.isFocused()) { try { new Notification({ title: String(title).slice(0, 120), body: String(body || "").slice(0, 240), icon: ICON }).show(); } catch (_) {} win.flashFrame(true); }
});

// the About section of the Home page shows these (the menu bar is gone on Windows / Linux)
ipcMain.handle("app-info", async () => ({ name: APP_NAME, version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
  engine: (await nativeCheck()) ? "native executables" : "WebAssembly", dataDir: app.getPath("userData") }));
ipcMain.handle("open-data-folder", () => shell.openPath(app.getPath("userData")));

function buildMenu() {   // macOS only: the system menu bar (app menu with About and Quit, Edit for copy/paste shortcuts)
  const isMac = process.platform === "darwin";
  const go = h => () => win && win.webContents.executeJavaScript(`location.hash=${JSON.stringify(h)}`);
  const template = [
    ...(isMac ? [{ role: "appMenu" }] : []),
    { label: "File", submenu: [
      { label: "Home", accelerator: "CmdOrCtrl+H", click: go("#home") },
      { label: "codeml: Prepare", accelerator: "CmdOrCtrl+1", click: go("#prepare") },
      { label: "MCMCtree: Set up", accelerator: "CmdOrCtrl+2", click: go("#dating") },
      { label: "Run", accelerator: "CmdOrCtrl+R", click: go("#run") },
      { type: "separator" }, isMac ? { role: "close" } : { role: "quit", label: "Exit" } ] },
    { role: "editMenu" },
    { label: "View", submenu: [ { role: "reload", accelerator: "F5" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }, { role: "toggleDevTools", accelerator: "F12" } ] },
    { label: "Help", submenu: [
      { label: "PAML on GitHub", click: () => shell.openExternal("https://github.com/abacus-gene/paml") },
      { label: "PAML manual (pamlDOC)", click: () => shell.openExternal("https://github.com/abacus-gene/paml/tree/master/doc") },
      { label: "TimeTree", click: () => shell.openExternal("https://timetree.org/") },
      { type: "separator" },
      { label: "Open data folder", click: () => shell.openPath(app.getPath("userData")) },
      { label: `About ${APP_NAME}`, click: async () => dialog.showMessageBox(win, { type: "info", title: APP_NAME, icon: ICON,
        message: `${APP_NAME} ${app.getVersion()}`,
        detail: `PAML 4.10.9 (codeml, baseml, mcmctree), ${(await nativeCheck()) ? "native executables" : "WebAssembly engine"}.\nElectron ${process.versions.electron} · Chromium ${process.versions.chrome}\n\nPAML: Yang Z. (2007) Mol Biol Evol 24:1586–1591. GPL-3.0.\nRun history is stored in:\n${app.getPath("userData")}` }) } ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  protocol.handle("app", (req) => {
    const u = new URL(req.url);
    if (u.host !== "studio") return new Response("not found", { status: 404 });
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html";
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT + path.sep)) return new Response("not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  setupDownloads(session.defaultSession);
  if (process.platform === "darwin") buildMenu(); else Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
