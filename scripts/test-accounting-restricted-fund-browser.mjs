import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "vite";

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean)
    .map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))].find(file => file && existsSync(file));
assert.ok(chrome, "Chrome is required for fund testing.");
const profile = mkdtempSync(path.join(tmpdir(), "erp-restricted-fund-browser-"));
const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(check, label) {
  for (let i = 0; i < 300; i++) {
    try { if (await check()) return; } catch { /* Browser may still be starting. */ }
    await delay(200);
  }
  throw new Error("Timeout: " + label);
}
let browser, socket;
try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  const args = ["--headless=new", "--disable-background-networking", "--disable-extensions", "--disable-sync",
    "--no-first-run", "--no-default-browser-check", "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
  if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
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
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timeout")); }, 10000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  for (const width of [1100, 600]) {
    await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await command("Page.navigate", { url: `http://127.0.0.1:${address.port}/scripts/fixtures/accounting-restricted-fund-browser.html?width=${width}` });
    let status = "";
    await wait(async () => {
      const response = await command("Runtime.evaluate", { expression:
        `location.search === "?width=${width}" ? document.querySelector("#test-result")?.textContent : ""`, returnByValue: true });
      status = response.result?.value || "";
      return status && status !== "pending";
    }, "Restricted fund browser test");
    assert.equal(status, "passed", "Restricted fund browser test: " + status);
  }
  console.log("Paginasi dana terikat lulus di Chrome desktop dan mobile.");
} finally {
  if (socket) socket.close();
  if (browser) browser.kill();
  await server.close(); await delay(700);
  const resolved = path.resolve(profile);
  if (path.dirname(resolved) === path.resolve(tmpdir()) && path.basename(resolved).startsWith("erp-restricted-fund-browser-"))
    rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
