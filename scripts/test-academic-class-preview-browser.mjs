import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "vite";

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean)
    .map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))].find(file => file && existsSync(file));
assert.ok(chrome, "Chrome is required for academic class preview testing.");
const profile = mkdtempSync(path.join(tmpdir(), "erp-class-preview-"));
const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
const args = ["--headless=new", "--disable-background-networking", "--disable-extensions", "--disable-sync",
  "--no-first-run", "--no-default-browser-check", "--remote-debugging-address=127.0.0.1",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
let browser, socket;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(check, label) {
  for (let i = 0; i < 300; i++) {
    try { if (await check()) return; } catch { /* Page may still be loading. */ }
    await delay(200);
  }
  throw new Error("Timeout: " + label);
}
try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  browser = spawn(chrome, args, { windowsHide: true, stdio: "ignore" });
  const active = path.join(profile, "DevToolsActivePort");
  await wait(() => existsSync(active), "Chrome");
  const port = readFileSync(active, "utf8").split(/\r?\n/)[0];
  const tab = await (await fetch("http://127.0.0.1:" + port + "/json/new?about:blank", { method: "PUT" })).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data), item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id); clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timeout")); }, 10000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error("Browser evaluation failed.");
    return result.result.value;
  };
  const click = label => evaluate(`Array.from(document.querySelectorAll("button")).find(b => b.textContent === ${JSON.stringify(label)}).click()`);
  await command("Page.navigate", { url: `http://127.0.0.1:${address.port}/scripts/fixtures/academic-class-preview.html` });
  await wait(() => evaluate('document.querySelector("dialog")?.open && document.body.textContent.includes("Santri Uji A")'), "first card");
  assert.equal(await evaluate('Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Sebelumnya").disabled'), true);
  await click("Berikutnya");
  await wait(() => evaluate('document.querySelector("article")?.textContent.includes("Santri Uji B")'), "second card");
  assert.equal(await evaluate('Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Berikutnya").disabled'), true);
  await click("Sebelumnya");
  await wait(() => evaluate('document.querySelector("article")?.textContent.includes("Santri Uji A")'), "previous card");
  await click("Tutup");
  await wait(() => evaluate('!!document.querySelector("#closed")'), "close");
  console.log("Academic class preview browser checks passed.");
} finally {
  if (socket) socket.close();
  if (browser) browser.kill();
  await server.close(); await delay(700);
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
  assert.ok(path.basename(resolved).startsWith("erp-class-preview-"));
  rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
