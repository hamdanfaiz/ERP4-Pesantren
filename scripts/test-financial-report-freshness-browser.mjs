import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const browserPath = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).flatMap(dir => [
    path.join(dir, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(dir, "Microsoft", "Edge", "Application", "msedge.exe"),
  ])].find(file => file && existsSync(file));
assert.ok(browserPath, "Chrome or Edge is required for financial report testing.");
const profileRoot = path.join(root, "node_modules");
const profile = mkdtempSync(path.join(profileRoot, "erp-report-freshness-"));
const server = await createServer({
  root,
  optimizeDeps: { noDiscovery: true, include: ["react", "react-dom/client", "react/jsx-runtime", "lucide-react", "@supabase/supabase-js", "fflate"] },
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
const args = ["--headless=new", "--disable-crash-reporter", "--disable-background-networking", "--disable-extensions", "--disable-sync",
  "--no-first-run", "--no-default-browser-check", "--remote-debugging-address=127.0.0.1",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
let browser, socket, browserStartError, failure;
let browserStderr = "";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(check, label) {
  for (let i = 0; i < 300; i++) {
    if (browserStartError) throw new Error(`Chrome could not start: ${browserStartError}`);
    try { if (await check()) return; } catch { /* Browser may still be starting. */ }
    await delay(200);
  }
  throw new Error("Timeout: " + label);
}
try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  browser = spawn(browserPath, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  browser.stderr?.on("data", chunk => { browserStderr = (browserStderr + chunk.toString()).slice(-4000); });
  browser.on("error", error => { browserStartError = error.message; });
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
  await command("Page.enable");
  await command("Runtime.enable");
  for (const width of [1100, 600]) {
    await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await command("Page.navigate", { url: `http://127.0.0.1:${address.port}/scripts/fixtures/financial-report-freshness.html?width=${width}` });
    let status = "";
    await wait(async () => {
      const response = await command("Runtime.evaluate", { expression:
        `location.search === "?width=${width}" ? document.querySelector("#test-result")?.textContent : ""`, returnByValue: true });
      status = response.result?.value || "";
      return status && status !== "pending";
    }, "Financial report browser test");
    assert.equal(status, "passed", "Financial report browser test: " + status);
  }
  console.log("Pembaruan laporan keuangan lulus.");
} catch (error) {
  failure = error;
} finally {
  if (socket) socket.close();
  if (browser) {
    if (process.platform === "win32" && browser.pid) {
      spawnSync("taskkill.exe", ["/PID", String(browser.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    } else browser.kill();
    await new Promise(resolve => {
      if (browser.exitCode !== null || browser.signalCode !== null) return resolve(undefined);
      const timer = setTimeout(() => resolve(undefined), 2500);
      browser.once("exit", () => { clearTimeout(timer); resolve(undefined); });
    });
  }
  await server.close();
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(profileRoot));
  assert.ok(path.basename(resolved).startsWith("erp-report-freshness-"));
  let cleanupError;
  for (let attempt = 0; attempt < 10; attempt++) {
    try { rmSync(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); cleanupError = undefined; break; }
    catch (error) {
      cleanupError = error;
      if (process.platform !== "win32" || !["EPERM", "EBUSY", "ENOTEMPTY"].includes(error?.code)) break;
      await delay(250);
    }
  }
  if (cleanupError) {
    if (failure) console.error("Pembersihan profil browser gagal setelah kegagalan uji: " + String(cleanupError));
    else if (process.platform === "win32" && ["EPERM", "EBUSY", "ENOTEMPTY"].includes(cleanupError.code))
      console.warn("Assertion browser lulus; Windows meninggalkan profil sementara di node_modules yang diabaikan Git.");
    else failure = cleanupError;
  }
}
if (failure) throw failure;
