import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map(p => path.join(p, "Google", "Chrome", "Application", "chrome.exe"))]
  .find(p => p && existsSync(p));
assert.ok(chrome, "Chrome diperlukan untuk uji kartu peserta.");
const bundle = await build({ stdin: { resolveDir: root, loader: "tsx", contents: `
  import React from 'react'; import {createRoot} from 'react-dom/client';
  import {CbtParticipantCards} from './src/components/CbtParticipantCards';
  window.print = () => { document.body.dataset.printed = 'yes'; };
  createRoot(document.getElementById('app')).render(<CbtParticipantCards rows={[
    {assignmentId:'a',studentName:'Aisyah',className:'VII A',examTitle:'Matematika'},
    {assignmentId:'b',studentName:'Faris',className:'VII B',examTitle:'Fikih'}]} />);
` }, bundle: true, write: false, platform: "browser", format: "iife" });
const server = createServer((req, res) => req.url === "/app.js"
  ? res.writeHead(200, { "Content-Type": "application/javascript" }).end(bundle.outputFiles[0].contents)
  : res.writeHead(200, { "Content-Type": "text/html" }).end('<!doctype html><body><div id="app"></div><script src="/app.js"></script></body>'));
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profile = mkdtempSync(path.join(tmpdir(), "erp4-cards-browser-"));
const args = ["--headless=new", "--disable-background-networking", "--no-first-run", "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
const browser = spawn(chrome, args, { windowsHide: true, stdio: "ignore" });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
let testError;
try {
  const active = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 150 && !existsSync(active); i++) await delay(200);
  assert.ok(existsSync(active), "Chrome tidak terbuka.");
  const port = readFileSync(active, "utf8").split(/\r?\n/)[0];
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let sequence = 0; const pending = new Map();
  socket.addEventListener("message", event => { const msg = JSON.parse(event.data), item = pending.get(msg.id);
    if (!item) return; pending.delete(msg.id); clearTimeout(item.timer); msg.error ? item.reject(new Error(msg.error.message)) : item.resolve(msg.result); });
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timeout")); }, 10000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await command("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text); return result.result?.value; };
  await command("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
  for (let i = 0; i < 100 && !(await evaluate("!!document.querySelector('details')")); i++) await delay(100);
  assert.equal(await evaluate("!!document.querySelector('details')"), true);
  await evaluate("document.querySelector('details').open=true; document.querySelector('input[type=checkbox]').click()");
  await delay(100);
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Cetak')).click()");
  for (let i = 0; i < 100 && !(await evaluate("document.body.dataset.printed === 'yes'")); i++) await delay(100);
  assert.equal(await evaluate("document.body.dataset.printed"), "yes");
  await command("Emulation.setEmulatedMedia", { media: "print" });
  assert.equal(await evaluate("document.querySelectorAll('#cbt-participant-cards-print article').length"), 1);
  assert.match(await evaluate("document.querySelector('#cbt-participant-cards-print').innerText"), /Aisyah[\s\S]*Matematika/);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('#app')).display"), "none");
  await evaluate("window.dispatchEvent(new Event('afterprint'))");
  await delay(100);
  assert.equal(await evaluate("!!document.querySelector('#cbt-participant-cards-print')"), false);
  console.log("Uji cetak kartu peserta CBT pada browser lulus.");
} catch (error) {
  testError = error;
} finally {
  socket?.close();
  const browserExit = new Promise(resolve => {
    if (browser.exitCode !== null || browser.signalCode !== null) resolve();
    else browser.once("exit", resolve);
  });
  if (process.platform === "win32" && browser.pid) {
    // Chromium browsers spawn child processes that can keep the temporary
    // profile locked after killing only the initial process.
    const stopped = spawnSync("taskkill.exe", ["/PID", String(browser.pid), "/T", "/F"], { windowsHide: true, encoding: "utf8" });
    if (stopped.error) console.warn(`Could not stop browser process tree: ${stopped.error.message}`);
    await Promise.race([browserExit, delay(5000)]);
  } else {
    browser.kill();
    await Promise.race([browserExit, delay(5000)]);
  }
  await new Promise(resolve => server.close(resolve)); await delay(700);
  assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()));
  assert.ok(path.basename(profile).startsWith("erp4-cards-browser-"));
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch (error) {
    if (testError) console.warn(`Temporary browser profile cleanup also failed: ${error.message}`);
    else throw error;
  }
  if (testError) throw testError;
}
