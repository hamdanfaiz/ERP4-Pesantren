import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Runs only a synthetic component fixture in a fresh, temporary browser profile.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
    .map((dir) => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')),
].find((candidate) => candidate && existsSync(candidate));
assert.ok(chrome, 'Install Chrome or set CHROME_BIN to run the component browser test.');
assert.equal(typeof WebSocket, 'function', 'Node.js 22 or newer is required.');

const bundle = await build({
  stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React, { useState } from 'react';
    import { createRoot } from 'react-dom/client';
    import { PpdbStageBoard } from './src/components/PpdbStageBoard';
    import { SupabasePpdbManager } from './src/pages/SupabasePpdbManager';
    import { PPDB_STAGES } from './src/utils/ppdbBulkStage';
    const labels = Object.fromEntries(PPDB_STAGES.map(stage => [stage, stage]));
    const candidates = Array.from({length: 26}, (_, i) => ({
      id: String(i), registrationId: 'PPDB-' + i, name: 'Calon ' + i, stage: 'Registered'
    }));
    window.moves = [];
    window.ppdbWrites = [];
    const candidate = {id:'c1',registrationId:'PPDB-UJI',name:'Calon Uji',stage:'Registered',gender:'L',
      examScores:{},interviewScores:{},religiousScores:{},notes:'',documents:{kk:false,birthCertificate:false,
        reportCards:false,ijazah:false,skhun:false,pasPhoto:false,downloadable:{}}};
    const originalFetch=window.fetch.bind(window);
    window.fetch=async (url,options) => {
      if(typeof url !== 'string' || !url.startsWith('/api/ppdb/')) return originalFetch(url,options);
      if(url.endsWith('/search')) return Response.json({candidates:[candidate],gradeLevels:[]});
      if(options?.method==='PATCH') window.ppdbWrites.push(JSON.parse(options.body));
      return Response.json({});
    };
    function Fixture() {
      const [canMove, setCanMove] = useState(false);
      const [page,setPage]=useState(false);
      return <><button id="mount-page" onClick={()=>setPage(!page)}>Detail PPDB</button>
        {page && <SupabasePpdbManager />}
        <button id="permission" onClick={() => setCanMove(!canMove)}>Ubah izin uji</button>
        <PpdbStageBoard candidates={candidates} labels={labels} canMove={canMove}
          onMove={(id, stage) => window.moves.push([id, stage])} /></>;
    }
    createRoot(document.getElementById('root')).render(<Fixture />);
  ` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'ppdb-synthetic-auth', setup(builder) {
    builder.onResolve({filter:/\.ttf\?url$/}, () => ({path:'font',namespace:'ppdb-font'}));
    builder.onLoad({filter:/.*/,namespace:'ppdb-font'}, () => ({contents:'export default "/unused-font.ttf"',loader:'js'}));
    builder.onResolve({filter:/\/(authSession|runtimeConfig|contexts\/AuthContext)$/}, args => {
      if(!args.importer.endsWith('SupabasePpdbManager.tsx')) return;
      return {path:args.path,namespace:'ppdb-fixture'};
    });
    builder.onLoad({filter:/.*/,namespace:'ppdb-fixture'}, args => ({loader:'js',contents:
      args.path.endsWith('authSession') ? 'export async function getAccessToken(){return "synthetic"}' :
      args.path.endsWith('runtimeConfig') ? 'export function publicRuntimeConfigValue(k){return k==="VITE_SUPABASE_PPDB_RUNTIME_ENABLED"?"true":"false"}' :
      'export function useAuth(){return {role:"Admin",user:{uid:"test",tenantId:"test",modulePermissions:window.fixturePermissions||{}}}}'
    }));
  }}],
});
const server = createServer((req, res) => {
  if (req.url === '/fixture.js') {
    res.writeHead(200, { 'content-type': 'application/javascript' }).end(bundle.outputFiles[0].contents);
  } else if (req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><div id="root"></div><script src="/fixture.js"></script>');
  } else res.writeHead(404).end();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const profile = mkdtempSync(path.join(tmpdir(), 'erp4-ppdb-browser-'));
const args = ['--headless=new', '--disable-background-networking', '--disable-extensions', '--disable-sync',
  '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage', '--disable-breakpad', '--remote-debugging-address=127.0.0.1',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'];
if (process.platform === 'linux' && process.env.CI) args.unshift('--no-sandbox');
const browser = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
let browserError = '';
browser.stderr.on('data', (chunk) => { browserError = (browserError + chunk.toString()).slice(-3000); });
browser.on('error', (error) => { browserError = error.message; });
let socket;
let testError;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 600 && !existsSync(activePort); i++) {
    if ((browser.exitCode !== null && browser.exitCode !== 0) || browserError.includes('spawn ')) throw new Error(`Chrome exited before the test started (${browser.exitCode}): ${browserError}`);
    await delay(100);
  }
  assert.ok(existsSync(activePort), `Chrome debugging endpoint did not start within 60s. ${browserError.trim() || "No Chrome diagnostics available."}`);
  const port = readFileSync(activePort, 'utf8').split(/\r?\n/)[0];
  const pageUrl = `http://127.0.0.1:${server.address().port}/`;
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(pageUrl)}`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id); clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 10000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  for (let i = 0; i < 100 && !(await evaluate('Boolean(document.querySelector("#permission"))')); i++) await delay(100);
  assert.equal(await evaluate('document.querySelectorAll("section").length'), 6);
  assert.equal(await evaluate('document.querySelectorAll("select,[draggable=true]").length'), 0);
  assert.equal(await evaluate('document.querySelectorAll("article").length'), 25);
  await evaluate('Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Tampilkan 25")).click()');
  await delay(50);
  assert.equal(await evaluate('document.querySelectorAll("article").length'), 26);
  await evaluate('document.querySelector("#permission").click()'); await delay(50);
  assert.equal(await evaluate('document.querySelectorAll("select").length'), 26);
  await evaluate(`(() => {const s = document.querySelector('article select'); s.value = 'Interview'; s.dispatchEvent(new Event('change', {bubbles: true}));})()`);
  assert.deepEqual(await evaluate('window.moves'), [['0', 'Interview']]);
  await evaluate(`(() => {const d = new DataTransfer(); d.setData('application/x-erp4-ppdb-candidate', '1');
    document.querySelectorAll('section')[4].dispatchEvent(new DragEvent('drop', {bubbles: true, dataTransfer: d}));})()`);
  assert.deepEqual(await evaluate('window.moves'), [['0', 'Interview'], ['1', 'Accepted']]);
  await evaluate('document.querySelector("#permission").click()'); await delay(50);
  assert.equal(await evaluate('document.querySelectorAll("select,[draggable=true]").length'), 0);
  await evaluate(`(() => {const d = new DataTransfer(); d.setData('application/x-erp4-ppdb-candidate', '2');
    document.querySelectorAll('section')[4].dispatchEvent(new DragEvent('drop', {bubbles: true, dataTransfer: d}));})()`);
  assert.equal((await evaluate('window.moves')).length, 2, 'read-only mode rejects drag and drop');
  await evaluate('document.querySelector("#mount-page").click()');
  for(let i=0;i<100 && !(await evaluate('Boolean([...document.querySelectorAll("button")].find(b=>b.textContent.includes("Detail & nilai")))'));i++) await delay(100);
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent.includes("Detail & nilai")).click()');
  for(let i=0;i<50 && !(await evaluate('Boolean(document.querySelector("dialog[open]"))'));i++) await delay(100);
  assert.equal(await evaluate('Boolean(document.querySelector("dialog[open]"))'),true);
  assert.match(await evaluate('document.querySelector("dialog[open]").textContent'),/Nilai ujian masuk/);
  await evaluate(`(() => { const input=document.querySelector('dialog[open] input[type="number"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'80');
    input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.includes('Tahfidz')).click()`); await delay(50);
  assert.match(await evaluate('document.querySelector("dialog[open]").textContent'),/Penilaian Al-Qur/);
  await evaluate(`(() => { const input=document.querySelector('dialog[open] input[type="number"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'75'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.includes('Simpan perubahan')).click()`); await delay(50);
  assert.match(await evaluate('document.querySelector("dialog[open] [role=alert]").textContent'),/tiga nilai/);
  await evaluate(`(() => { const input=document.querySelector('dialog[open] input[type="number"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,''); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='Ujian masuk').click()`); await delay(50);
  assert.equal(await evaluate('document.querySelector(\'dialog[open] input[type="number"]\').value'),'80');
  await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.includes('Simpan perubahan')).click()`);
  for(let i=0;i<50 && !(await evaluate('window.ppdbWrites.length'));i++) await delay(100);
  assert.equal((await evaluate('window.ppdbWrites'))[0].workflow.examScores.math,80);
  await evaluate('document.querySelector("#mount-page").click()'); await delay(50);
  await evaluate('window.fixturePermissions={"ppdb.field.religious-assessment":false}; document.querySelector("#mount-page").click()');
  for(let i=0;i<100 && !(await evaluate('Boolean([...document.querySelectorAll("button")].find(b=>b.textContent.includes("Detail & nilai")))'));i++) await delay(100);
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent.includes("Detail & nilai")).click()'); await delay(100);
  assert.equal(await evaluate(`[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.includes('Tahfidz'))`),false);
  await evaluate('document.querySelector(\'dialog[open] button[aria-label="Tutup detail calon santri"]\').click()');
  assert.equal(await evaluate('Boolean(document.querySelector("dialog[open]"))'),false);
  console.log('PPDB browser component test passed with synthetic candidates.');
} catch (error) {
  testError = error;
} finally {
  if (socket && socket.readyState === WebSocket.OPEN) {
    const socketClosed = new Promise((resolve) => {
      if (socket.readyState === WebSocket.CLOSED) resolve();
      else socket.addEventListener('close', resolve, { once: true });
    });
    try { socket.send(JSON.stringify({ id: 999999, method: 'Browser.close' })); } catch {}
    await Promise.race([socketClosed, delay(3000)]);
  }
  if (socket) socket.close();
  if (browser.exitCode === null && browser.signalCode === null) browser.kill();
  await Promise.race([new Promise((resolve) => {
    if (browser.exitCode !== null || browser.signalCode !== null) resolve();
    else browser.once('exit', resolve);
  }), delay(5000)]);
  await new Promise((resolve) => server.close(resolve));
  await delay(500);
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
  assert.ok(path.basename(resolved).startsWith('erp4-ppdb-browser-'));
  try {
    rmSync(resolved, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch (error) {
    if (testError) console.warn(`Temporary browser profile cleanup also failed: ${error.message}`);
    else throw error;
  }
  if (testError) throw testError;
}
