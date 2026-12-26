import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium",
  ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean)
    .map(p => path.join(p, "Google", "Chrome", "Application", "chrome.exe"))].find(p => p && existsSync(p));
assert.ok(chrome, "Chrome diperlukan untuk pengujian antarmuka.");
const mocks = { name: "fixture-mocks", setup(build) {
  build.onResolve({ filter: /\.ttf\?url$/ }, () => ({ path: "font", namespace: "fixture" }));
  build.onResolve({ filter: /(?:contexts\/AuthContext|hooks\/useSystemSettings)$/ }, args =>
    ({ path: args.path.includes("AuthContext") ? "auth" : "settings", namespace: "fixture" }));
  build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({
    loader: "js",
    contents: args.path === "font" ? 'export default "/font.ttf"' : args.path === "auth"
      ? 'export const useAuth=()=>({role:"Admin",user:{uid:"test",name:"Admin Uji",email:"admin@example.invalid",tenantName:"Pesantren Uji"},logout:()=>{window.fixtureLoggedOut=true}})'
      : 'export const useSystemSettings=()=>({getUserAllowedModules:()=>["dashboard","master-data","users","settings","ppdb","cbt","tahfidz","boarding","academic","lms","library","finance","communication","healthcare","cooperative","laundry","enterprise","erp","hris","ga","document","alumni","crm","donation","marketplace","intelligence"]})'
  }));
} };
const bundle = await build({ stdin: { resolveDir: root, loader: "tsx", contents: `
  import React,{useRef,useState} from "react"; import {createRoot} from "react-dom/client";
  import {Sidebar} from "./src/components/Sidebar"; import {HeaderAccountMenu} from "./src/components/HeaderAccountMenu";
  import {ConnectionProvider} from "./src/contexts/ConnectionContext"; import {ConnectionIndicator} from "./src/components/ConnectionIndicator";
  import {PageReportActions} from "./src/components/PageReportActions"; import {MasterDataExchange} from "./src/components/MasterDataExchange";
  import {FrontendOverview} from "./src/pages/FrontendOverview";
  function Fixture(){ const ref=useRef(null);const [mobile,setMobile]=useState(false);const [exchange,setExchange]=useState(false);
    const [landing,setLanding]=useState(false);
    if(landing)return <FrontendOverview branding={{logoUrl:"",schoolName:"Pesantren Uji"}} onLoginClick={()=>setLanding(false)} />;
    return <ConnectionProvider><div style={{display:"flex",height:"100vh"}}><Sidebar activeModule="dashboard" onNavigate={id=>window.fixtureModule=id}
      mobileOpen={mobile} onCloseMobile={()=>setMobile(false)} /><div><header><button id="mobile" onClick={()=>setMobile(true)}>Navigasi</button>
      <ConnectionIndicator/><HeaderAccountMenu/><button id="exchange" onClick={()=>setExchange(true)}>Pertukaran</button>
      <button id="landing" onClick={()=>setLanding(true)}>Beranda</button></header>
      <PageReportActions root={ref} moduleName="Dashboard"/><div ref={ref}><h2>Daftar</h2>
      <table><thead><tr><th>Nama</th><th>Aksi</th></tr></thead><tbody><tr><td>Santri Uji</td><td><button>Ubah</button></td></tr></tbody></table></div></div>
      {exchange&&<MasterDataExchange canImportStudents canExportStudents importStructures={["Gedung"]} exportStructures={[]}
       onClose={()=>setExchange(false)} onTransfer={(mode,dataset)=>{window.fixtureTransfer=[mode,dataset];setExchange(false)}}/>}</div></ConnectionProvider>
  } createRoot(document.getElementById("app")).render(<Fixture/>);` }, bundle: true, write: false, platform: "browser", plugins: [mocks] });
const styles = readFileSync(path.join(root, "src/index.css"), "utf8");
const css = styles.split(".erp-public-v2")[1].split(".erp-sidebar-slot")[0];
const legacyLandingCss = styles.split("/* Public landing page styling */")[1].split("/* Shared ERP4 design primitives")[0];
const shellCss = styles.split("/* Floating application navigation */")[1].split("/* ERP4 shared design system */")[0];
let ready = true;
const server = createServer((req, res) => {
  if (req.url === "/assets/pesantren-campus-banner.jpg") return res.writeHead(200, { "Content-Type": "image/jpeg" }).end(readFileSync(path.join(root, "src/assets/pesantren-campus-banner.jpg")));
  if (req.url === "/health/ready") return res.writeHead(ready ? 200 : 503, { "Content-Type": "application/json" }).end(JSON.stringify({ status: ready ? "ready" : "unavailable" }));
  if (req.url === "/control/offline" || req.url === "/control/online") { ready = req.url.endsWith("/online"); return res.end("ok"); }
  if (req.url === "/app.js") return res.writeHead(200, { "Content-Type": "application/javascript" }).end(bundle.outputFiles[0].contents);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><html><head><style>
  :root{--erp-text:#172b25;--erp-text-muted:#53675e;--erp-surface:#fff;--erp-surface-subtle:#e9f0ec;--erp-border:#cbd5ce;--erp-brand:#08775c;--erp-focus:#08775c}
  *{box-sizing:border-box}body{margin:0;background:#e7f0eb;font:14px system-ui}button{cursor:pointer;border:0;background:none;color:inherit;font:inherit} .erp-public-v2${css} @layer components { ${legacyLandingCss} } ${shellCss}</style></head>
  <body><div id="app"></div><script src="/app.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const profile = mkdtempSync(path.join(tmpdir(), "erp4-ui-browser-"));
const browser = spawn(chrome, [...(process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : []),
  "--headless=new", "--disable-background-networking", "--no-first-run", "--remote-debugging-address=127.0.0.1",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
let browserDiagnostic = "";
browser.stderr?.on("data", chunk => { browserDiagnostic = (browserDiagnostic + chunk.toString()).slice(-2000); });
browser.on("error", error => { browserDiagnostic += error.message; });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
let testError;
try {
  const active = path.join(profile, "DevToolsActivePort");
  let port;
  for (let i = 0; i < 600 && !port; i++) {
    if ((browser.exitCode !== null && browser.exitCode !== 0) || browserDiagnostic.includes("spawn ")) {
      throw new Error(`Browser exited before DevTools started (${browser.exitCode}): ${browserDiagnostic.trim() || "no diagnostics"}`);
    }
    if (existsSync(active)) {
      const candidate = readFileSync(active, "utf8").split(/\r?\n/)[0].trim();
      if (/^\d+$/.test(candidate)) port = candidate;
    }
    await delay(100);
  }
  assert.ok(port, "Browser DevTools tidak siap dalam 60 detik. " + (browserDiagnostic.trim() || "Tidak ada diagnostik browser."));
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let sequence = 0; const pending = new Map();
  socket.addEventListener("message", event => { const message = JSON.parse(event.data), item = pending.get(message.id);
    if (!item) return; pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result); });
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + " timeout")); }, 10000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text); return result.result?.value; };
  const waitFor = async expression => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await delay(100); } throw Error("Gagal: " + expression); };
  await command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await command("Page.navigate", { url: "http://127.0.0.1:" + server.address().port + "/" });
  await waitFor("!!document.querySelector('.erp-connection-button.is-online')");
  await evaluate("document.querySelector('.erp-sidebar-toggle').click()");
  await waitFor("document.querySelector('.erp-sidebar-slot').classList.contains('is-collapsed')");
  await evaluate("document.querySelector('.erp-sidebar-toggle').click(); document.querySelector('[aria-label=\"Master Data\"]').click()");
  assert.equal(await evaluate("window.fixtureModule"), "master-data");
  await evaluate("document.querySelector('.erp-account-trigger').click()");
  await waitFor("document.querySelector('.erp-account-popover').textContent.includes('Admin Uji')");
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await waitFor("!document.querySelector('.erp-account-popover')");
  await evaluate("fetch('/control/offline').then(()=>window.dispatchEvent(new Event('online')))");
  await waitFor("!!document.querySelector('.erp-connection-button.is-offline')");
  await evaluate("fetch('/control/online').then(()=>window.dispatchEvent(new Event('online')))");
  await waitFor("!!document.querySelector('.erp-connection-button.is-online')");
  await waitFor("!!document.querySelector('.erp-page-report')");
  await evaluate("document.querySelector('.erp-page-report summary').click(); new MutationObserver(()=>{const f=document.querySelector('iframe');if(f)f.contentWindow.print=()=>{window.fixturePrinted=f.contentDocument.body.textContent}}).observe(document.body,{childList:true}); document.querySelector('.erp-page-report button').click()");
  await waitFor("!!window.fixturePrinted");
  assert.match(await evaluate("window.fixturePrinted"), /Santri Uji/);
  assert.doesNotMatch(await evaluate("window.fixturePrinted"), /Ubah/);
  await evaluate("document.querySelector('#exchange').click()");
  await waitFor("!!document.querySelector('[role=dialog]')");
  await evaluate("document.querySelector('[role=dialog] select').value='Gedung'; document.querySelector('[role=dialog] select').dispatchEvent(new Event('change',{bubbles:true}));");
  await evaluate("[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Pilih berkas')).click()");
  await waitFor("!!window.fixtureTransfer");
  assert.deepEqual(await evaluate("window.fixtureTransfer"), ["import", "Gedung"]);
  await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 800, deviceScaleFactor: 1, mobile: false });
  await evaluate("document.querySelector('#mobile').click()");
  await waitFor("document.querySelector('.erp-sidebar-slot').classList.contains('is-mobile-open')");
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
  await waitFor("!document.querySelector('.erp-sidebar-slot').classList.contains('is-mobile-open')");
  await evaluate("document.querySelector('#landing').click()");
  await waitFor("!!document.querySelector('.erp-public-hero')");
  assert.match(await evaluate("document.querySelector('.erp-public-hero h1').textContent"), /Rabbani/);
  await waitFor("!!document.querySelector('.erp-public-preview .erp-preview-screen')");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.erp-preview-screen')).display"), "grid");
  assert.match(await evaluate("document.querySelector('.erp-public-preview figcaption').textContent"), /Pratinjau/);
  assert.match(await evaluate("getComputedStyle(document.querySelector('.erp-public-banner')).backgroundImage"), /pesantren-campus-banner/);
  assert.equal(await evaluate("document.querySelector('.erp-public-banner').getBoundingClientRect().top"), 0);
  assert.equal(await evaluate("document.querySelector('.erp-public-header').getBoundingClientRect().height"), 72);
  assert.equal(await evaluate("document.querySelectorAll('.erp-preview-stack .erp-preview-screen').length"), 3);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.erp-preview-screen')).borderRadius"), "1px");
  await evaluate("window.scrollTo(0, 300)");
  await waitFor("document.querySelector('.erp-public-header').classList.contains('is-scrolled')");
  assert.equal(await evaluate("Math.round(document.querySelector('.erp-public-header').getBoundingClientRect().top)"), 0);
  await evaluate("window.scrollTo(0, 0)");
  await waitFor("!document.querySelector('.erp-public-header').classList.contains('is-scrolled')");
  assert.equal(await evaluate("!!document.querySelector('.erp-preview-browser')"), false);
  assert.notEqual(await evaluate("getComputedStyle(document.querySelector('.erp-preview-screen')).transform"), "none");
  const registrationStyle = await evaluate(`(() => {
    const button = document.querySelector('.erp-public-register');
    const style = getComputedStyle(button);
    const highlight = getComputedStyle(button, '::before');
    return {
      background: style.backgroundImage,
      shadow: style.boxShadow,
      textShadow: style.textShadow,
      transition: style.transitionProperty,
      highlightBackground: highlight.backgroundImage,
      highlightPosition: highlight.position,
    };
  })()`);
  assert.match(registrationStyle.background, /linear-gradient/);
  assert.match(registrationStyle.shadow, /inset/);
  assert.match(registrationStyle.shadow, /0px 4px 0px/);
  assert.match(registrationStyle.textShadow, /rgb|rgba/);
  assert.match(registrationStyle.transition, /transform/);
  assert.match(registrationStyle.highlightBackground, /linear-gradient/);
  assert.equal(registrationStyle.highlightPosition, "absolute");
  await evaluate("document.documentElement.classList.add('dark')");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.erp-public-hero h1')).color"), "rgb(20, 56, 44)");
  if (process.env.ERP4_UI_SCREENSHOT_PATH) {
    await command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await delay(500);
    const capture = await command("Page.captureScreenshot", { format: "png" });
    writeFileSync(process.env.ERP4_UI_SCREENSHOT_PATH, Buffer.from(capture.data, "base64"));
  }
  console.log("Uji navigasi, koneksi, akun, cetak, pertukaran data, dan landing page lulus.");
} catch (error) {
  testError = error;
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    const socketClosed = new Promise(resolve => {
      if (socket.readyState === WebSocket.CLOSED) resolve();
      else socket.addEventListener("close", resolve, { once: true });
    });
    try { socket.send(JSON.stringify({ id: 999999, method: "Browser.close" })); } catch {}
    await Promise.race([socketClosed, delay(3000)]);
  }
  socket?.close();
  const browserExit = new Promise(resolve => {
    if (browser.exitCode !== null || browser.signalCode !== null) resolve();
    else browser.once("exit", resolve);
  });
  if (browser.exitCode === null && browser.signalCode === null) {
    if (process.platform === "win32" && browser.pid) {
      const stopped = spawnSync("taskkill.exe", ["/PID", String(browser.pid), "/T", "/F"], { windowsHide: true, encoding: "utf8" });
      if (stopped.error) browser.kill();
    } else browser.kill();
  }
  await Promise.race([browserExit, delay(5000)]);
  await new Promise(resolve => server.close(resolve));
  await delay(500);
  const resolvedProfile = path.resolve(profile);
  assert.equal(path.dirname(resolvedProfile), path.resolve(tmpdir()));
  assert.ok(path.basename(resolvedProfile).startsWith("erp4-ui-browser-"));
  let cleanupError;
  for (let attempt = 0; attempt < 10; attempt++) {
    try { rmSync(resolvedProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); cleanupError = undefined; break; }
    catch (error) {
      cleanupError = error;
      if (process.platform !== "win32" || !["EPERM", "EBUSY", "ENOTEMPTY"].includes(error?.code)) break;
      await delay(250);
    }
  }
  if (cleanupError && !testError) throw cleanupError;
}
if (testError) throw testError;
