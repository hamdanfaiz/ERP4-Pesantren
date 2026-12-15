import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Opt-in, synthetic VQE-only end-to-end test. No browser profile or user session is reused.
const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium',
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
    .map((dir) => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')),
].find((candidate) => candidate && existsSync(candidate));
assert.ok(chrome, 'Install Chrome or set CHROME_BIN.');
assert.equal(typeof WebSocket, 'function', 'Node.js 22 or newer is required.');
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assert.equal(target, 'staging', 'This test requires explicitly enabled VQE staging.');
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tenantId = randomUUID();
const email = `rbac-browser-${tenantId}@example.test`;
const password = `Uat-${randomUUID()}-Aa1!`;
let tenantCreated = false;
let uid;
let profileCreated = false;
let server;
let browser;
let profileDir;
const sockets = new Set();

async function port() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const result = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return result;
}

async function waitFor(check, message, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await check()) return; } catch { /* Retry until the deadline. */ }
    await delay(200);
  }
  throw new Error(message);
}

async function connectPage(debugPort, origin) {
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' });
  assert.ok(response.ok, 'Chrome page creation failed.');
  const targetInfo = await response.json();
  const socket = new WebSocket(targetInfo.webSocketDebuggerUrl);
  sockets.add(socket);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error('Chrome command failed.'));
    else request.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('Chrome command timed out.')); }, 10000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error('Browser evaluation failed.');
    return result.result.value;
  };
  const button = (label) => `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === ${JSON.stringify(label)} && b.getClientRects().length > 0)`;
  const hasButton = (label) => evaluate(`Boolean(${button(label)})`);
  const click = async (label) => {
    await waitFor(() => hasButton(label), `Button ${label} was not available.`);
    await evaluate(`${button(label)}.click()`);
  };
  await command('Page.enable');
  await command('Page.navigate', { url: origin });
  await click('Masuk ke Sistem');
  await waitFor(() => evaluate('Boolean(document.querySelector("#login-email"))'), 'Login form was not available.');
  for (const [selector, value] of [['#login-email', email], ['#login-password', password]]) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    await command('Input.insertText', { text: value });
  }
  await click('Masuk');
  await click('Tahfidz');
  await waitFor(() => hasButton('Riwayat Setoran'), 'Tahfidz tabs did not load.');
  return { hasButton, focus: async () => {
    await command('Page.bringToFront');
    await waitFor(() => evaluate('document.visibilityState === "visible"'), 'Browser tab did not become visible.');
    await evaluate('window.dispatchEvent(new Event("focus"))');
  }, close: async () => {
    socket.close();
    sockets.delete(socket);
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${targetInfo.id}`).catch(() => {});
  } };
}

try {
  const tenant = await admin.from('tenants').insert({ id: tenantId,
    slug: `rbac-browser-${tenantId.slice(0, 12)}`, name: 'UAT Browser RBAC Sintetis', status: 'active' });
  if (tenant.error) throw new Error('Synthetic tenant creation failed.');
  tenantCreated = true;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic account creation failed.');
  uid = created.data.user.id;
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenantId, email,
    display_name: 'UAT Ustadz Browser', role: 'ustadz', status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  profileCreated = true;

  const appPort = await port();
  const origin = `http://127.0.0.1:${appPort}/`;
  server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
    cwd: process.cwd(), windowsHide: true, stdio: 'ignore', env: { ...process.env,
      HOST: '127.0.0.1', PORT: String(appPort), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: anonKey,
      SUPABASE_TAHFIDZ_RUNTIME_ENABLED: 'true', VITE_SUPABASE_TAHFIDZ_RUNTIME_ENABLED: 'true',
    },
  });
  await waitFor(async () => server.exitCode === null && (await fetch(origin)).ok, 'Local app did not start.');
  profileDir = mkdtempSync(path.join(tmpdir(), 'erp4-rbac-browser-'));
  const args = ['--headless=new', '--disable-background-networking', '--disable-extensions', '--disable-sync',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0', `--user-data-dir=${profileDir}`, 'about:blank'];
  if (process.platform === 'linux' && process.env.CI) args.unshift('--no-sandbox');
  browser = spawn(chrome, args, { windowsHide: true, stdio: 'ignore' });
  const activePort = path.join(profileDir, 'DevToolsActivePort');
  await waitFor(() => existsSync(activePort), 'Chrome debugging endpoint did not start.', 20000);
  const debugPort = readFileSync(activePort, 'utf8').split(/\r?\n/)[0];

  const baseline = await connectPage(debugPort, origin);
  assert.equal(await baseline.hasButton('Pencapaian Tahfidz'), true, 'Default Ustadz permission shows the tab.');
  assert.equal(await baseline.hasButton('Input Setoran'), true, 'Default Ustadz permission shows the action.');
  const savePermissions = async (permissions) => {
    const update = await admin.from('profiles').update({ module_permissions: permissions })
      .eq('tenant_id', tenantId).eq('user_id', uid).select('module_permissions').single();
    assert.ok(!update.error, 'The staging permissions could not be saved.');
    assert.deepEqual(update.data.module_permissions, permissions, 'The staging permissions were not persisted.');
  };
  await savePermissions({ 'tahfidz.tab.badges': false, 'tahfidz.action.record-setoran': false });
  await baseline.focus();
  await waitFor(async () => !(await baseline.hasButton('Pencapaian Tahfidz'))
    && !(await baseline.hasButton('Input Setoran')) && await baseline.hasButton('Riwayat Setoran'),
  'The open session did not refresh its permissions on focus.');
  const restricted = await connectPage(debugPort, origin);
  assert.equal(await restricted.hasButton('Pencapaian Tahfidz'), false, 'The restricted tab must be hidden after login.');
  assert.equal(await restricted.hasButton('Input Setoran'), false, 'The restricted action must be hidden after login.');
  assert.equal(await restricted.hasButton('Riwayat Setoran'), true, 'An allowed tab must remain visible.');
  await restricted.close();
  await savePermissions({});
  await baseline.focus();
  await waitFor(async () => await baseline.hasButton('Pencapaian Tahfidz') && await baseline.hasButton('Input Setoran'),
    'The open session did not refresh restored permissions.');
  await baseline.close();
  console.log('VQE browser RBAC UAT passed: login, saved tab/action overrides, new and focused sessions, and restored permissions.');
} finally {
  for (const socket of sockets) socket.close();
  browser?.kill();
  server?.kill();
  try {
    if (profileCreated || tenantCreated) await isolateSyntheticTenantFixture(admin, {
      tenantIds: tenantCreated ? [tenantId] : [], userIds: profileCreated ? [uid] : [],
    });
  } finally {
    if (uid && !profileCreated) {
      const result = await admin.auth.admin.updateUserById(uid, { ban_duration: '876600h' });
      if (result.error) throw new Error('Synthetic Auth isolation failed.');
    }
    if (profileDir) {
      await delay(800);
      const resolved = path.resolve(profileDir);
      assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
      assert.ok(path.basename(resolved).startsWith('erp4-rbac-browser-'));
      rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }
}
