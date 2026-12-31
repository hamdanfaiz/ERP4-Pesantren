import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const browser = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).flatMap(dir => [
    path.join(dir, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(dir, "Microsoft", "Edge", "Application", "msedge.exe"),
  ])].find(file => file && existsSync(file));
assert.ok(browser, "Chrome or Edge is required for navigation layout testing.");
const profileRoot = path.join(root, "node_modules");
const profile = mkdtempSync(path.join(profileRoot, "erp-nav-layout-"));
const server = await createServer({
  root,
  optimizeDeps: { noDiscovery: true, include: ["react", "react-dom/client", "react/jsx-runtime", "lucide-react"] },
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
let child;
let socket;
let testFailure;
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function waitFor(check, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { if (await check()) return; } catch { /* page or DevTools is still loading */ }
    await delay(100);
  }
  throw new Error(`Timeout: ${label}`);
}

async function stopBrowser(processHandle) {
  if (!processHandle || processHandle.exitCode !== null || processHandle.signalCode !== null) return true;
  return new Promise(resolve => {
    let settled = false;
    const finish = stopped => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(stopped);
    };
    const timer = setTimeout(() => finish(false), 10000);
    processHandle.once("exit", () => finish(true));
    if (process.platform === "win32") {
      const killer = spawn("taskkill.exe", ["/PID", String(processHandle.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      killer.once("error", () => processHandle.kill());
      killer.once("exit", code => { if (code !== 0) processHandle.kill(); });
    } else processHandle.kill();
  });
}

try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  const browserArgs = ["--headless=new", "--force-prefers-reduced-motion", "--disable-gpu", "--disable-background-networking",
    "--disable-extensions", "--no-first-run", "--no-default-browser-check", "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"];
  if (process.platform === "linux" && process.env.CI) browserArgs.unshift("--no-sandbox");
  child = spawn(browser, browserArgs, { windowsHide: true, stdio: "ignore" });
  const activePortFile = path.join(profile, "DevToolsActivePort");
  await waitFor(() => existsSync(activePortFile), "browser DevTools", 30000);
  const port = readFileSync(activePortFile, "utf8").split(/\r?\n/)[0];
  const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  if (!response.ok) throw new Error(`Browser DevTools could not create a tab (${response.status}).`);
  const tab = await response.json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  const browserErrors = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown")
      browserErrors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text || "Unspecified page exception");
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error")
      browserErrors.push(message.params.args.map(arg => arg.value || arg.description || "").join(" "));
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out.`)); }, 10000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.result?.description || result.exceptionDetails.text || "Browser assertion failed.");
    return result.result.value;
  };
  await command("Page.enable");
  await command("Runtime.enable");
  for (const width of [1100, 600]) {
    await command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    const navigation = await command("Page.navigate", { url: `http://127.0.0.1:${address.port}/scripts/fixtures/hierarchical-navigation.html?viewport=${width}` });
    if (navigation.errorText) throw new Error(`Could not open navigation fixture: ${navigation.errorText}`);
    try {
      await waitFor(async () => {
        const result = await evaluate('document.querySelector("#test-result")?.textContent || ""');
        return result !== "" && result !== "pending";
      }, `responsive navigation assertions at ${width}px`);
    } catch (error) {
      const details = await evaluate('JSON.stringify({url:location.href,readyState:document.readyState,body:document.body.innerText.slice(0,500)})').catch(() => "page state unavailable");
      throw new Error(`${error.message}; page ${details}; browser errors: ${browserErrors.join(" | ") || "none"}`);
    }
    const result = await evaluate('document.querySelector("#test-result")?.textContent || "no result"');
    assert.equal(result, "passed", `Desktop/mobile navigation at ${width}px: ${result}`);
  }
  await command("Browser.close").catch(() => undefined);
  for (let attempt = 0; attempt < 20 && child?.exitCode === null && child?.signalCode === null; attempt++) await delay(50);
  console.log("Navigasi desktop dan seluler lulus di Chrome/Edge.");
} catch (error) {
  testFailure = error;
  throw error;
} finally {
  if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
  const browserStopped = await stopBrowser(child);
  await server.close();
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(profileRoot));
  assert.ok(path.basename(resolved).startsWith("erp-nav-layout-"));
  if (!browserStopped) {
    const message = "Browser process did not exit; temporary profile left intact for cleanup.";
    if (testFailure) console.error(message); else throw new Error(message);
  } else {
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
      if (testFailure) console.error("Temporary browser profile cleanup failed after the test error.");
      else if (process.platform === "win32" && ["EPERM", "EBUSY", "ENOTEMPTY"].includes(cleanupError.code))
        console.warn("Browser assertions passed; Windows retained the temporary profile under ignored node_modules.");
      else throw cleanupError;
    }
  }
}
