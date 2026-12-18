import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testShell = process.argv.includes("--shell");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))]
  .find(file => file && existsSync(file));
assert.ok(chrome, "Chrome diperlukan untuk pengujian antrean offline.");
const bundle = await build({ entryPoints: [path.join(root, "scripts/offline-outbox-browser-fixture.ts")],
  bundle: true, write: false, platform: "browser", format: "iife" });
const server = createServer((req, res) => {
  if (req.url === "/fixture.js") res.writeHead(200, { "Content-Type": "application/javascript" }).end(bundle.outputFiles[0].contents);
  else if (req.url === "/fixture") res.writeHead(200, { "Content-Type": "text/html" }).end('<!doctype html><script defer src="/fixture.js"></script><body></body>');
  else if (testShell && req.url === "/runtime-config.json") res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ VITE_SUPABASE_URL: "https://example.invalid", PRIVATE_TEST_SECRET: "must-not-be-cached" }));
  else if (testShell) {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const dist = path.resolve(root, "dist");
    const file = path.resolve(dist, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!file.startsWith(dist + path.sep) || !existsSync(file)) { res.writeHead(404).end(); return; }
    const type = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json" }[path.extname(file)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type }).end(readFileSync(file));
  } else res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profile = mkdtempSync(path.join(tmpdir(), "erp4-offline-browser-"));
const args = ["--headless=new", "--disable-background-networking", "--no-first-run", "--remote-debugging-address=127.0.0.1",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
const browser = spawn(chrome, args, { windowsHide: true, stdio: "ignore" });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  const active = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 300 && !existsSync(active); i++) await delay(200);
  assert.ok(existsSync(active), "Chrome tidak terbuka.");
  const port = readFileSync(active, "utf8").split(/\r?\n/)[0];
  const tab = await (await fetch("http://127.0.0.1:" + port + "/json/new?about:blank", { method: "PUT" })).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let seq = 0; const pending = new Map();
  socket.addEventListener("message", event => {
    const msg = JSON.parse(event.data), item = pending.get(msg.id);
    if (!item) return;
    pending.delete(msg.id); clearTimeout(item.timer);
    if (msg.error) item.reject(new Error(msg.error.message)); else item.resolve(msg.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timeout")); }, 10000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  await command("Page.navigate", { url: origin + "/fixture" });
  let result;
  for (let i = 0; i < 300; i++) {
    const value = await command("Runtime.evaluate", { expression: "document.body && ({result:document.body.dataset.result,error:document.body.dataset.error})", returnByValue: true });
    result = value.result?.value;
    if (result?.result) break;
    await delay(200);
  }
  assert.equal(result?.result, "ok", result?.error || "Uji antrean offline melewati batas waktu.");
  console.log("Uji antrean terenkripsi, isolasi, konflik dan sinkronisasi bersamaan lulus.");
  if (testShell) {
    const evaluate = async expression => {
      const value = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (value.exceptionDetails) throw new Error(value.exceptionDetails.text);
      return value.result?.value;
    };
    assert.equal(await evaluate(`(async () => { await navigator.serviceWorker.register('/offline-sw.js'); await navigator.serviceWorker.ready; return true; })()`), true);
    for (let i = 0; i < 100 && !(await evaluate("!!navigator.serviceWorker.controller")); i++) await delay(100);
    assert.equal(await evaluate("!!navigator.serviceWorker.controller"), true, "Service worker belum mengontrol halaman.");
    const cached = await evaluate(`(async () => { const r = await caches.match('/runtime-config.json'); return r && await r.json(); })()`);
    assert.equal(cached.VITE_SUPABASE_URL, "https://example.invalid");
    assert.equal(cached.PRIVATE_TEST_SECRET, undefined);
    server.close(); server.closeAllConnections();
    await command("Page.navigate", { url: origin + "/" });
    let shell = false;
    for (let i = 0; i < 100; i++) {
      try { shell = await evaluate("location.pathname === '/' && !!document.querySelector('#root')"); } catch { /* Navigation in progress. */ }
      if (shell) break;
      await delay(100);
    }
    assert.equal(shell, true, "Shell tidak tersedia saat server terputus.");
    assert.equal(await evaluate(`(async () => { const r = await fetch('/runtime-config.json'); return (await r.json()).VITE_SUPABASE_URL; })()`), "https://example.invalid");
    assert.equal(await evaluate(`(async () => { try { await fetch('/api/private'); return false; } catch { return true; } })()`), true);
    console.log("Uji shell build saat server terputus dan pembatasan cache konfigurasi lulus.");
  }
} finally {
  socket?.close(); browser.kill(); if (server.listening) await new Promise(resolve => server.close(resolve)); await delay(700);
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
  assert.ok(path.basename(resolved).startsWith("erp4-offline-browser-"));
  rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
