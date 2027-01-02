import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map(dir => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))]
  .find(file => file && existsSync(file));
assert.ok(chrome, "Chrome diperlukan untuk uji gateway.");
const bundle = await build({ stdin: { contents: `
  import React from "react";
  import {createRoot} from "react-dom/client";
  import {FinancePaymentGateway} from "./src/components/FinancePaymentGateway";
  globalThis.calls = [];
  globalThis.fetch = async (url, options) => {
    globalThis.calls.push([url, options?.body ? JSON.parse(options.body) : null]);
    let data = url.endsWith("/status") ? {id:"p1",billId:"b1",orderId:"o1",bank:"bca",amount:100,state:"settled",environment:"sandbox",virtualAccount:"12345678"} :
      url.endsWith("/payments") && options?.body ? {id:"p1",billId:"b1",orderId:"o1",bank:"bca",amount:100,state:"pending",environment:"sandbox",virtualAccount:"12345678"} :
      url.endsWith("/payments") ? [] : {enabled:true,environment:"sandbox",providers:{
        midtrans:{enabled:true,environment:"sandbox",banks:["bca","bni","bri","cimb","permata"]},
        xendit:{enabled:false,environment:null,banks:[]}
      }};
    return Response.json(data);
  };
  createRoot(document.body).render(<FinancePaymentGateway locked={false} bills={[{id:"b1",santriName:"Santri Uji",type:"SPP",amount:100,paidAmount:0,status:"unpaid"}]}/>);
`, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, platform: "browser", format: "iife",
  define: { "process.env.NODE_ENV": '"test"' },
  plugins: [{ name: "synthetic-auth", setup(b) {
    b.onResolve({ filter: /^\.\.\/authSession$/ }, () => ({ path: "auth", namespace: "test-auth" }));
    b.onLoad({ filter: /.*/, namespace: "test-auth" }, () => ({ contents: 'export const getAccessToken = async () => "synthetic";' }));
  } }] });
const server = createServer((req, res) => req.url === "/fixture.js"
  ? res.writeHead(200, { "Content-Type": "application/javascript" }).end(bundle.outputFiles[0].contents)
  : res.writeHead(200, { "Content-Type": "text/html" }).end('<!doctype html><body><script defer src="/fixture.js"></script></body>'));
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profile = mkdtempSync(path.join(tmpdir(), "erp4-gateway-browser-"));
const args = ["--headless=new", "--disable-background-networking", "--no-first-run", "--remote-debugging-address=127.0.0.1",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"];
if (process.platform === "linux" && process.env.CI) args.unshift("--no-sandbox");
const browser = spawn(chrome, args, { windowsHide: true, stdio: "ignore" });
let socket;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  const active = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 150 && !existsSync(active); i++) await delay(200);
  assert.ok(existsSync(active), "Chrome tidak siap.");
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
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error("Evaluasi gagal.");
    return result.result.value;
  };
  const wait = async expression => {
    for (let i = 0; i < 150; i++) { try { if (await evaluate(expression)) return; } catch {} await delay(100); }
    throw new Error("Kondisi browser tidak tercapai: " + expression);
  };
  const click = text => `Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
  await command("Page.navigate", { url: "http://127.0.0.1:" + server.address().port });
  await wait(`Boolean(${click("Jalankan simulasi")})`);
  await evaluate(`(${click("Jalankan simulasi")}).click()`);
  await wait('document.body.textContent.includes("Rp100.000")');
  await wait(`Boolean(${click("Buat Virtual Account")} && document.querySelector('[aria-label="Tagihan"] option[value="b1"]'))`);
  await evaluate(`(() => { const s=document.querySelector('[aria-label="Tagihan"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(s,"b1"); s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await wait(`Boolean(${click("Buat Virtual Account")} && !(${click("Buat Virtual Account")}).disabled)`);
  await evaluate(`(${click("Buat Virtual Account")}).click()`);
  await wait('document.body.textContent.includes("Menunggu pembayaran")');
  await evaluate(`(${click("Periksa status")}).click()`);
  await wait('document.body.textContent.includes("Lunas")');
  assert.equal(await evaluate('globalThis.calls.filter(c=>c[1]).length'), 2);
  console.log("Uji browser simulator, pembuatan VA sintetis, dan pemeriksaan status lulus.");
} finally {
  socket?.close(); browser.kill(); server.close();
  await delay(500);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Temporary browser files may still be closing. */ }
}
