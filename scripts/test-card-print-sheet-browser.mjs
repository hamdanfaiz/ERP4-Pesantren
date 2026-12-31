import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "vite";

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean)
    .map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))].find(file => file && existsSync(file));
assert.ok(chrome, "Chrome is required for card print sheet testing.");
const profile = mkdtempSync(path.join(tmpdir(), "erp-card-print-"));
const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
const args = ["--headless=new", "--disable-crash-reporter", "--disable-background-networking", "--disable-extensions", "--disable-sync",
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
async function waitForDevToolsFile(file, process) {
  for (let i = 0; i < 300; i++) {
    if (existsSync(file)) return;
    if (process.exitCode !== null || process.signalCode !== null) {
      throw new Error(`Chromium exited before DevTools started (code ${process.exitCode ?? "none"}, signal ${process.signalCode ?? "none"}). Set CHROME_BIN to a working Chromium executable.`);
    }
    await delay(200);
  }
  throw new Error("Timeout: Chromium DevTools startup.");
}
async function stopBrowser(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), 5000);
    child.once("exit", () => { clearTimeout(timer); resolve(true); });
    child.kill();
  });
}
try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  browser = spawn(chrome, args, { windowsHide: true, stdio: "ignore" });
  const active = path.join(profile, "DevToolsActivePort");
  await waitForDevToolsFile(active, browser);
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
  await command("Page.navigate", { url: `http://127.0.0.1:${address.port}/scripts/fixtures/card-print-sheet.html` });
  await wait(() => evaluate('document.querySelectorAll(".erp-card").length === 9'), "cards");
  await wait(() => evaluate('document.body.dataset.artworkAspect || ""'), "card artwork aspect checks");
  assert.equal(await evaluate('document.body.dataset.artworkAspect'), "passed");
  assert.equal(await evaluate('document.querySelectorAll(".erp-card-sheet").length'), 2);
  await click("Cetak");
  await wait(() => evaluate('!!document.body.dataset.result'), "default print");
  let result = JSON.parse(await evaluate('document.body.dataset.result'));
  assert.equal(result.sheets, 2); assert.equal(result.cards, 9);
  assert.ok(Math.abs(result.width - 85.6 * 96 / 25.4) < 1);
  assert.ok(Math.abs(result.height - 54 * 96 / 25.4) < 1);
  assert.equal(result.breaks, true); assert.equal(result.columns, "repeat(2, 85.6mm)");
  const a4Document = await evaluate('document.body.dataset.printDocument');
  await click("Letter");
  await wait(() => evaluate('document.querySelectorAll(".erp-card-sheet").length === 3'), "letter sheets");
  await evaluate('delete document.body.dataset.result');
  await click("Cetak");
  await wait(() => evaluate('!!document.body.dataset.result'), "letter print");
  result = JSON.parse(await evaluate('document.body.dataset.result'));
  assert.equal(result.sheets, 3); assert.equal(result.cards, 9);
  assert.equal(result.page, true); assert.equal(result.columns, "repeat(1, 85.6mm)");
  const letterDocument = await evaluate('document.body.dataset.printDocument');
  const { frameTree } = await command("Page.getFrameTree");
  for (const [html, pages] of [[a4Document, 2], [letterDocument, 3]]) {
    await command("Page.setDocumentContent", { frameId: frameTree.frame.id, html: "<!doctype html>" + html });
    const pdf = await command("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
    const contents = Buffer.from(pdf.data, "base64").toString("latin1");
    assert.equal((contents.match(/\/Type\s*\/Page\b/g) || []).length, pages, "PDF page count");
  }
  console.log("Card print sheet browser checks passed.");
} finally {
  if (socket) socket.close();
  const browserStopped = await stopBrowser(browser);
  await server.close();
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
  assert.ok(path.basename(resolved).startsWith("erp-card-print-"));
  if (browserStopped) {
    try { rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
    catch (error) { console.warn("Unable to remove isolated browser profile:", error?.code || "cleanup error"); }
  } else console.warn("Browser did not exit; leaving its isolated temporary profile in place.");
}
