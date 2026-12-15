// Small, fixed bridge between the page and the desktop shell
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pamlDesktop", {
  platform: process.platform,
  keepAwake: (on) => ipcRenderer.send("keep-awake", !!on),
  notify: (title, body) => ipcRenderer.send("notify", title, body),
  appInfo: () => ipcRenderer.invoke("app-info"),
  openDataFolder: () => ipcRenderer.invoke("open-data-folder"),
  // native PAML
  pamlAvailable: () => ipcRenderer.invoke("paml-available"),
  nativeStatus: () => ipcRenderer.invoke("paml-native-status"),
  nativeRecheck: () => ipcRenderer.invoke("paml-native-recheck"),
  pamlRun: (job) => ipcRenderer.invoke("paml-run", job),
  pamlCancel: (id) => ipcRenderer.send("paml-cancel", id),
  // optional AI assistant (the user's own API key; questions and reference excerpts only)
  ai: { getConfig: () => ipcRenderer.invoke("ai-config-get"), setConfig: (c) => ipcRenderer.invoke("ai-config-set", c), ask: (req) => ipcRenderer.invoke("ai-ask", req),
    sysInfo: () => ipcRenderer.invoke("sys-info"), ollamaStatus: () => ipcRenderer.invoke("ollama-status"), ollamaStart: () => ipcRenderer.invoke("ollama-start"),
    ollamaInstall: () => ipcRenderer.invoke("ollama-install"), ollamaPull: (m) => ipcRenderer.invoke("ollama-pull", m),
    // built-in local AI (llama.cpp + Gemma 4)
    llmStatus: () => ipcRenderer.invoke("llm-status"), llmDownload: (id) => ipcRenderer.invoke("llm-download", id), llmCancel: () => ipcRenderer.invoke("llm-cancel"),
    llmImport: () => ipcRenderer.invoke("llm-import"), llmDelete: (id) => ipcRenderer.invoke("llm-delete", id), llmStart: () => ipcRenderer.invoke("llm-start"), llmStop: () => ipcRenderer.invoke("llm-stop"),
    onProgress: (cb) => { const h = (_e, d) => cb(d); ipcRenderer.on("ai-progress", h); return () => ipcRenderer.removeListener("ai-progress", h); } },
  onPamlOut: (id, cb) => { const h = (_e, rid, text) => { if (rid === id) cb(text); }; ipcRenderer.on("paml-out", h); return () => ipcRenderer.removeListener("paml-out", h); }
});
