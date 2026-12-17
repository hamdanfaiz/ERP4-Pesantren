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
    import { PPDB_STAGES } from './src/utils/ppdbBulkStage';
    const labels = Object.fromEntries(PPDB_STAGES.map(stage => [stage, stage]));
    const candidates = Array.from({length: 26}, (_, i) => ({
      id: String(i), registrationId: 'PPDB-' + i, name: 'Calon ' + i, stage: 'Registered'
    }));
    window.moves = [];
    function Fixture() {
      const [canMove, setCanMove] = useState(false);
      return <><button id="permission" onClick={() => setCanMove(!canMove)}>Ubah izin uji</button>
        <PpdbStageBoard candidates={candidates} labels={labels} canMove={canMove}
          onMove={(id, stage) => window.moves.push([id, stage])} /></>;
    }
    createRoot(document.getElementById('root')).render(<Fixture />);
  ` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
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
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 600 && !existsSync(activePort); i++) {
    if (browser.exitCode !== null || browserError.includes('spawn ')) throw new Error(`Chrome exited before the test started (${browser.exitCode}): ${browserError}`);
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
  console.log('PPDB browser component test passed with synthetic candidates.');
} finally {
  if (socket) socket.close();
  browser.kill();
  await new Promise((resolve) => server.close(resolve));
  await delay(500);
  const resolved = path.resolve(profile);
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
  assert.ok(path.basename(resolved).startsWith('erp4-ppdb-browser-'));
  rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
