import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';
import { computeSourceFingerprint } from './build-source-fingerprint.mjs';
import { verifyDeployment } from './verify-deployment-target.mjs';

// Never reuse a browser profile or a live user session.
const requestedTarget = process.env.ERP4_SUPABASE_TEST_TARGET || 'local';
assert.ok(['local', 'staging'].includes(requestedTarget));
if (requestedTarget === 'local') {
  for (const file of ['.env', '.env.local', '.env.development', '.env.development.local']) {
    assert.ok(!existsSync(file), `Remove ${file} from the isolated test checkout before running.`);
  }
}
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assert.equal(target, requestedTarget);
if (target === 'local') assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname));
const hosted = process.env.ERP4_NAVIGATION_HOSTED === 'true';
if (hosted) {
  assert.equal(target, 'staging', 'Hosted navigation requires VQE staging.');
  await verifyDeployment({
    baseUrl: 'https://lightgreen-jay-425688.hostingersite.com',
    expectedSupabaseUrl: url,
    expectedSourceSha256: computeSourceFingerprint(process.cwd()),
  });
}
const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
    .map((dir) => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')),
].find((candidate) => candidate && existsSync(candidate));
assert.ok(chrome, 'Chrome is required for module navigation UAT.');
assert.equal(typeof WebSocket, 'function', 'Node.js 22 or newer is required.');

const labels = ['Dashboard', 'Master Data', 'Users', 'PPDB', 'CBT', 'Tahfidz', 'Boarding',
  'Academic', 'LMS', 'Library', 'Finance', 'Accounting', 'Communications', 'Clinic', 'Canteen', 'Laundry',
  'Kitchen', 'Fleet & Logistics', 'Multi-unit', 'HCM', 'Facilities', 'E-Document', 'Alumni', 'Donor', 'ZIZWAF',
  'Marketplace', 'Research Center'];
const continueOnModuleError = process.env.ERP4_NAVIGATION_CONTINUE_ON_MODULE_ERROR === 'true';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(check, message, timeout = 30000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    try { if (await check()) return; } catch { /* retry */ }
    await delay(200);
  }
  throw new Error(message);
}
async function freePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}
async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise(resolve => {
    let settled = false;
    const finish = stopped => {
      if (settled) return;
      settled = true; clearTimeout(timer); resolve(stopped);
    };
    const timer = setTimeout(() => finish(false), 10000);
    child.once('exit', () => finish(true));
    if (process.platform === 'win32') {
      const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.once('error', () => child.kill());
      killer.once('exit', code => { if (code !== 0) child.kill(); });
    } else child.kill();
  });
}
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const tenantId = randomUUID();
const email = `navigation-${tenantId}@example.test`;
const password = `Uat-${randomUUID()}-Aa1!`;
let tenantCreated = false;
let userId;
let profileCreated = false;
const roleAuthIds = [];
const roleProfileIds = [];
let server;
let browser;
let profileDir;
let socket;
let testFailure;
try {
  const tenant = await admin.from('tenants').insert({ id: tenantId, slug: `nav-${tenantId.slice(0, 12)}`,
    name: 'UAT Navigasi Sintetis', status: 'active' });
  if (tenant.error) throw new Error('Synthetic tenant creation failed.');
  tenantCreated = true;
  const account = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (account.error || !account.data.user) throw new Error('Synthetic account creation failed.');
  userId = account.data.user.id;
  const profile = await admin.from('profiles').insert({ user_id: userId, tenant_id: tenantId, email,
    display_name: 'Admin Navigasi UAT', role: 'admin', status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  profileCreated = true;

  let origin = 'https://lightgreen-jay-425688.hostingersite.com/';
  if (!hosted) {
    const appPort = await freePort();
    origin = `http://127.0.0.1:${appPort}/`;
    const cleanEnv = Object.fromEntries(Object.entries(process.env)
      .filter(([key]) => !/^(?:VITE_)?SUPABASE_|^PII_/.test(key)));
    const flags = Object.fromEntries(Array.from(readFileSync('.env.example', 'utf8')
      .matchAll(/^((?:VITE_)?SUPABASE_[A-Z_]+_RUNTIME_ENABLED)=/gm), ([, key]) => [key, 'true']));
    // This test never enables public registration or external integrations.
    delete flags.SUPABASE_PUBLIC_PPDB_RUNTIME_ENABLED;
    flags.VITE_SUPABASE_COMMUNICATION_ANNOUNCEMENTS = 'true';
    flags.VITE_SUPABASE_SYSTEM_SETTINGS = 'true';
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      windowsHide: true, stdio: 'ignore', env: { ...cleanEnv, ...flags, PUBLIC_PPDB_ENABLED: 'false', HOST: '127.0.0.1',
        PORT: String(appPort), NODE_ENV: 'development', SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey,
        VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: anonKey,
        PII_ENCRYPTION_KEY: randomBytes(32).toString('hex'), PII_FINGERPRINT_KEY: randomBytes(32).toString('hex') },
    });
    await waitFor(async () => server.exitCode === null && (await fetch(origin)).ok, 'Local app did not start.', 60000);
  }
  profileDir = mkdtempSync(path.join(tmpdir(), 'erp4-nav-browser-'));
  const args = ['--headless=new', '--disable-background-networking', '--disable-extensions', '--disable-sync',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0', `--user-data-dir=${profileDir}`, 'about:blank'];
  if (process.platform === 'linux' && process.env.CI) args.unshift('--no-sandbox');
  browser = spawn(chrome, args, { windowsHide: true, stdio: 'ignore' });
  const activePort = path.join(profileDir, 'DevToolsActivePort');
  await waitFor(() => existsSync(activePort), 'Chrome debugging endpoint did not start.');
  const debugPort = readFileSync(activePort, 'utf8').split(/\r?\n/)[0];
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' });
  assert.ok(response.ok, 'Chrome page creation failed.');
  socket = new WebSocket((await response.json()).webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  const failures = [];
  const apiRequests = new Map();
  const studentRequests = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push('uncaught browser exception');
    if (message.method === 'Network.requestWillBeSent') {
      const requestUrl = new URL(message.params.request.url);
      if (requestUrl.origin === new URL(origin).origin && requestUrl.pathname.startsWith('/api/')) {
        apiRequests.set(message.params.requestId, {
          method: message.params.request.method || 'GET',
          path: requestUrl.pathname,
        });
        if (requestUrl.pathname === '/api/master-data/students') studentRequests.push(Date.now());
      }
    }
    if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
      const url = new URL(message.params.response.url);
      if (url.origin === new URL(origin).origin && url.pathname.startsWith('/api/')) {
        const request = apiRequests.get(message.params.requestId);
        failures.push(`${message.params.response.status} ${request?.method || 'GET'} ${url.pathname}`);
      }
    }
    if (message.method === 'Network.responseReceived' || message.method === 'Network.loadingFinished'
      || message.method === 'Network.loadingFailed') {
      apiRequests.delete(message.params.requestId);
    }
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
  const button = (label, sidebar = false) => `Array.from(document.querySelectorAll(${JSON.stringify(sidebar
    ? '.erp-sidebar-panel button.erp-sidebar-item' : 'button')})).find(b => b.textContent.trim() === ${JSON.stringify(label)} && b.getClientRects().length > 0)`;
  const click = async (label, sidebar = false) => {
    const element = button(label, sidebar);
    await waitFor(() => evaluate(`Boolean(${element} && !(${element}).disabled)`), `Button ${label} missing.`);
    await evaluate(`(${element}).click()`);
  };
  const assertRendered = async (label) => {
    await delay(400);
    try {
      await waitFor(() => apiRequests.size === 0, `API requests did not settle for ${label}.`, hosted ? 15000 : 20000);
    } catch {
      throw new Error(`API response headers did not arrive for ${label}: ${[...apiRequests.values()]
        .map(({ method, path }) => `${method} ${path}`).join(', ')}`);
    }
    if (label === 'Master Data' || label === 'Master Data / Data Entitas') {
      await delay(2000);
      const recent = studentRequests.filter(time => Date.now() - time < 4000);
      assert.ok(recent.length <= 4, 'Daftar santri dimuat berulang tanpa perubahan tampilan.');
    }
    const text = await evaluate('document.querySelector("main").innerText');
    const currentExceptions = exceptions.splice(0);
    const currentFailures = failures.splice(0);
    assert.ok(!/Fitur ini belum tersedia saat ini\.|Akses Modul Dibatasi|Akses Platform SuperAdmin|Modul .+ belum dapat ditampilkan/.test(text),
      `${label} rendered a placeholder or access denial.`);
    assert.equal(currentExceptions.length, 0, `Browser exception while opening ${label}.`);
    assert.equal(currentFailures.length, 0, `API failure while opening ${label}: ${currentFailures.join(', ')}`);
  };
  await command('Runtime.enable');
  await command('Network.enable');
  await command('Page.enable');
  await command('Page.navigate', { url: origin });
  await click('Masuk ke Sistem');
  await waitFor(() => evaluate('Boolean(document.querySelector("#login-email"))'), 'Login form missing.');
  for (const [selector, value] of [['#login-email', email], ['#login-password', password]]) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    await command('Input.insertText', { text: value });
  }
  await click('Masuk');
  await waitFor(() => evaluate('Boolean(document.querySelector(".erp-sidebar-panel"))'), 'Admin dashboard missing.');
  let tabsChecked = 0;
  const moduleFailures = [];
  for (const label of labels) {
    try {
    await click(label, true);
    const element = button(label, true);
    await waitFor(() => evaluate(`Boolean((${element})?.getAttribute('aria-current') === 'page'
      && document.querySelector('main h1, main h2'))`),
    `Module ${label} did not render.`);
    await assertRendered(label);
    // ERPTabs buttons only change the selected view. Never click form or action buttons.
    const tabCount = await evaluate('document.querySelector("main .erp-tabs")?.querySelectorAll("button.erp-tab-control:not(:disabled)").length || 0');
    for (let index = 0; index < tabCount; index++) {
      const tab = `document.querySelector("main .erp-tabs")?.querySelectorAll("button.erp-tab-control:not(:disabled)")[${index}]`;
      const tabName = await evaluate(`(${tab})?.innerText.trim() || "tab ${index + 1}"`);
      await evaluate(`(${tab})?.click()`);
      await waitFor(() => evaluate(`(${tab})?.getAttribute("aria-pressed") === "true"`),
        `Tab ${tabName} did not activate in ${label}.`);
      await assertRendered(`${label} / ${tabName}`);
      tabsChecked++;
    }
    // Exercise the vertical section menu and its mobile select.
    const currentSectionControls = () => evaluate("(" + (() => {
      const nav = document.querySelector("main .erp-section-navigation");
      const select = Array.from(document.querySelectorAll("main [data-erp-section-select]")).find(el => el.getClientRects().length);
      if (nav && nav.getClientRects().length) return Array.from(nav.querySelectorAll("button")).map(b => b.textContent.trim());
      return select ? Array.from(select.options).map(o => o.textContent.trim()) : [];
    }).toString() + ")()");
    const selectVisibleSection = name => evaluate("(" + (name => {
      const nav = document.querySelector("main .erp-section-navigation");
      const select = Array.from(document.querySelectorAll("main [data-erp-section-select]")).find(el => el.getClientRects().length);
      if (nav && nav.getClientRects().length) {
        const button = Array.from(nav.querySelectorAll("button")).find(b => b.textContent.trim() === name);
        if (!button) return false;
        button.click(); return true;
      }
      const option = select && Array.from(select.options).find(o => o.textContent.trim() === name);
      if (!option) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, option.value);
      select.dispatchEvent(new Event("change", { bubbles: true })); return true;
    }).toString() + ")(" + JSON.stringify(name) + ")");
    const groupNames = () => evaluate("(" + (() => {
      const select = document.querySelector('main [data-erp-group-select]');
      if (select && select.getClientRects().length) return Array.from(select.options).map(o => o.textContent.trim());
      return Array.from(document.querySelectorAll('main [data-erp-section-groups] button')).filter(b => b.getClientRects().length).map(b => b.textContent.trim());
    }).toString() + ")()");
    const activeGroupName = () => evaluate("(" + (() => {
      const select = document.querySelector('main [data-erp-group-select]');
      const button = document.querySelector('main [data-erp-section-groups] [aria-pressed="true"]');
      return select && select.getClientRects().length ? select.value
        : button && button.getClientRects().length ? button.textContent.trim() : undefined;
    }).toString() + ")()");
    const selectGroup = async name => {
      await evaluate("(" + (group => {
        const select = document.querySelector('main [data-erp-group-select]');
        if (select && select.getClientRects().length) {
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, group);
          select.dispatchEvent(new Event('change', { bubbles: true }));
        } else Array.from(document.querySelectorAll('main [data-erp-section-groups] button'))
          .find(b => b.textContent.trim() === group)?.click();
      }).toString() + ")(" + JSON.stringify(name) + ")");
      await waitFor(async () => await activeGroupName() === name, 'Group did not activate: ' + name);
    };
    const sectionControls = async () => {
      const names = await groupNames();
      if (!names.length) return currentSectionControls();
      const active = await activeGroupName();
      const sections = [];
      for (const name of names) { await selectGroup(name); sections.push(...await currentSectionControls()); }
      if (active) await selectGroup(active);
      return sections;
    };
    const selectSection = async name => {
      const primary = `Array.from(document.querySelectorAll('main [aria-label="Submodul Accounting"] button')).find(b => b.textContent.trim() === ${JSON.stringify(name)})`;
      if (await evaluate(`Boolean(${primary})`)) { await evaluate(`(${primary}).click()`); return true; }
      if (await selectVisibleSection(name)) return true;
      for (const group of await groupNames()) {
        await selectGroup(group);
        if (await selectVisibleSection(name)) return true;
      }
      if (label === 'Accounting') {
        const budget = `Array.from(document.querySelectorAll('main [aria-label="Submodul Accounting"] button')).find(b => b.textContent.trim() === 'Anggaran & Keuangan')`;
        if (await evaluate(`Boolean(${budget})`)) {
          await evaluate(`(${budget}).click()`);
          for (const group of await groupNames()) { await selectGroup(group); if (await selectVisibleSection(name)) return true; }
        }
      }
      return false;
    };
    const checkedSections = new Set();
    const sectionQueue = await sectionControls();
    if (label === 'Accounting' && await evaluate(`Boolean(document.querySelector('main [aria-label="Submodul Accounting"]'))`)) {
      assert.ok(await evaluate(`document.querySelector('main [aria-label="Submodul Accounting"] button[aria-pressed="true"]')?.textContent.trim() === 'Akuntansi'`),
        'Accounting must open the accounting workspace by default.');
      assert.ok(await selectSection('Anggaran & Keuangan'), 'Budget workspace missing.');
      await waitFor(() => evaluate(`document.querySelector('main [aria-label="Submodul Accounting"] button[aria-pressed="true"]')?.textContent.trim() === 'Anggaran & Keuangan'`), 'Budget workspace did not open.');
      for (const next of await sectionControls()) if (!sectionQueue.includes(next)) sectionQueue.push(next);
      assert.ok(await selectSection('Akuntansi'), 'Accounting workspace could not be reopened.');
      await waitFor(() => evaluate(`document.querySelector('main [aria-label="Submodul Accounting"] button[aria-pressed="true"]')?.textContent.trim() === 'Akuntansi'`), 'Accounting workspace did not reopen.');
    }
    for (let index = 0; index < sectionQueue.length && index < 60; index++) {
      const name = sectionQueue[index];
      if (checkedSections.has(name)) continue;
      if (!await selectSection(name)) {
        assert.ok(await selectSection("Akuntansi"), "Section disappeared in " + label);
        assert.ok(await selectSection(name), "Section could not be opened in " + label);
      }
      await waitFor(async () => {
        const current = await evaluate("(" + (() => {
          const nav = document.querySelector("main .erp-section-navigation");
          const select = Array.from(document.querySelectorAll("main [data-erp-section-select]")).find(el => el.getClientRects().length);
          return nav && nav.getClientRects().length
            ? nav.querySelector('[aria-current="page"]')?.textContent.trim()
            : select?.selectedOptions[0]?.textContent.trim();
        }).toString() + ")()");
        return current === name || (name === "Akuntansi" && current === "Bagan Akun");
      }, "Section did not activate: " + label + " / " + name);
      await assertRendered(label + " / " + name);
      if (label === 'Communications' && name === 'Bantuan & Helpdesk') {
        const ticketSubject = `UAT Helpdesk ${tenantId}`;
        await evaluate(`document.querySelector('main form input[maxlength="180"]')?.focus()`);
        await command('Input.insertText', { text: ticketSubject });
        await evaluate(`document.querySelector('main form textarea[maxlength="4000"]')?.focus()`);
        await command('Input.insertText', { text: 'Uji tampilan riwayat tiket sintetis.' });
        await click('Kirim tiket');
        await waitFor(() => evaluate(`document.querySelector('main')?.innerText.includes(${JSON.stringify(ticketSubject)})`),
          'Synthetic Helpdesk ticket did not appear in the list.');
        await waitFor(() => evaluate('Array.from(document.querySelectorAll("main summary")).some(summary => summary.textContent.includes("Riwayat tiket (1)"))'),
          'Helpdesk creation history did not appear.');
        await evaluate('(() => { const summary = Array.from(document.querySelectorAll("main summary")).find(item => item.textContent.includes("Riwayat tiket")); const details = summary?.closest("details"); if (details && !details.open) summary.click(); })()');
        await waitFor(() => evaluate(`document.querySelector("main")?.innerText.includes("Tiket dibuat · Terbuka")
          && document.querySelector("main")?.innerText.includes("Admin Navigasi UAT (Admin)")`),
          'Helpdesk creation history or authorized actor label did not render.');
        await click('Proses');
        await waitFor(() => evaluate('Array.from(document.querySelectorAll("main summary")).some(summary => summary.textContent.includes("Riwayat tiket (2)"))'),
          'Helpdesk status transition history did not refresh.');
        await evaluate('(() => { const summary = Array.from(document.querySelectorAll("main summary")).find(item => item.textContent.includes("Riwayat tiket")); const details = summary?.closest("details"); if (details && !details.open) summary.click(); })()');
        await waitFor(() => evaluate('document.querySelector("main")?.innerText.includes("Terbuka → Diproses")'),
          'Helpdesk status transition was not visible in the timeline.');
        const ticketHistoryText = await evaluate('document.querySelector("main")?.innerText || ""');
        assert.ok(ticketHistoryText.includes('Admin Navigasi UAT (Admin)'), 'Helpdesk history displays the tenant-scoped operator name and role.');
        await assertRendered('Communications / Helpdesk ticket history');
      }
      checkedSections.add(name); tabsChecked++;
      if (name === 'Akuntansi') for (const next of await sectionControls()) if (!sectionQueue.includes(next)) sectionQueue.push(next);
    }
    if (label === 'Facilities' || label === 'Fleet & Logistics') {
      for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await command('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1, mobile: false });
        const section = label === 'Facilities' ? 'Servis aset' : 'Servis armada';
        assert.ok(await selectSection(section), section + ' missing.');
        await waitFor(() => evaluate('Boolean(document.querySelector("main h2") && Array.from(document.querySelectorAll("main button")).some(b => b.textContent.trim() === "Catat servis"))'), 'Maintenance workspace missing.');
        await click('Catat servis');
        await waitFor(() => evaluate('Boolean(document.querySelector("main form input[type=date]"))'), 'Maintenance form missing.');
        assert.ok(await evaluate('(() => { const f = document.querySelector("main form input[type=date]")?.closest("form"); if (!f) return false; const r = f.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; })()'), 'Maintenance form exceeds viewport.');
        await click('Batal');
        await waitFor(() => evaluate('!document.querySelector("main form input[type=date]")'), 'Maintenance form did not close.');
        if (label === 'Fleet & Logistics') {
          assert.ok(await selectSection('Perjalanan armada'), 'Fleet trips missing.');
          await click('Catat keberangkatan');
          await waitFor(() => evaluate('Boolean(document.querySelector("dialog[open] input[type=number]"))'), 'Fleet departure dialog missing.');
          assert.ok(await evaluate('(() => { const d = document.querySelector("dialog[open]"); const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.height <= innerHeight + 1; })()'), 'Fleet dialog exceeds viewport.');
          await evaluate('Array.from(document.querySelectorAll("dialog[open] button")).find(b => b.textContent.trim() === "Batal")?.click()');
          await waitFor(() => evaluate('!document.querySelector("dialog[open]")'), 'Fleet dialog did not close.');
        }
        await assertRendered(label + ' / ' + section);
      }
      await command('Emulation.clearDeviceMetricsOverride');
    }
    if (label === 'Facilities') {
      assert.ok(await selectSection('Aset & Inventaris'), 'Facilities asset workspace missing.');
      for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await command('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1, mobile: false });
        for (const [tab, add] of [['Daftar Aset', 'Tambah aset'], ['Stok Operasional', 'Tambah inventaris']]) {
          await click(tab);
          await click(add);
          await waitFor(() => evaluate('Boolean(document.querySelector("dialog[open] form"))'), 'Facilities form dialog did not open.');
          assert.ok(await evaluate('(() => { const d = document.querySelector("dialog[open]"); const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.height <= innerHeight + 1; })()'),
            'Facilities form exceeds viewport.');
          await evaluate('Array.from(document.querySelectorAll("dialog[open] button")).find(b => b.textContent.trim() === "Batal")?.click()');
          await waitFor(() => evaluate('!document.querySelector("dialog[open]")'), 'Facilities form dialog did not close.');
        }
      }
      await command('Emulation.clearDeviceMetricsOverride');
    }
    } catch (error) {
      const detail = `${label}: ${error instanceof Error ? error.message : 'unknown UAT failure'}`;
      moduleFailures.push(detail);
      if (!continueOnModuleError) throw error;
      console.error('Module UAT failed; continuing diagnostic pass: ' + detail);
      await command('Emulation.clearDeviceMetricsOverride').catch(() => {});
    }
  }
  if (target === 'local') {
    const promote = await admin.from('profiles').update({ role: 'super_admin' })
      .eq('tenant_id', tenantId).eq('user_id', userId).select('role').single();
    assert.ok(!promote.error && promote.data.role === 'super_admin', 'Synthetic platform role update failed.');
    await command('Page.reload');
    await click('Pengaturan', true);
    await waitFor(() => evaluate('Boolean(document.querySelector("main h1, main h2"))'), 'Platform settings did not render.');
    await assertRendered('Pengaturan');
    await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await waitFor(() => evaluate('Boolean(Array.from(document.querySelectorAll("main [data-erp-section-select]")).find(el => el.getClientRects().length))'), 'Mobile settings selector missing.');
    const settingsOptions = await evaluate('Array.from(Array.from(document.querySelectorAll("main [data-erp-section-select]")).find(el => el.getClientRects().length).options, option => option.value)');
    assert.deepEqual(settingsOptions, ['general', 'organization', 'security', 'integrations', 'mobile', 'backup']);
    for (const value of settingsOptions) {
      await evaluate(`(() => { const select = Array.from(document.querySelectorAll('main [data-erp-section-select]')).find(el => el.getClientRects().length); select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await waitFor(() => evaluate(`Array.from(document.querySelectorAll('main [data-erp-section-select]')).find(el => el.getClientRects().length)?.value === ${JSON.stringify(value)}`), 'Mobile settings section did not activate: ' + value);
    }
    await command('Emulation.clearDeviceMetricsOverride');
  }
  // Exercise actual sign-in and sidebar boundaries for each role and assigned staff scope.
  // Each account belongs only to this synthetic tenant and is isolated in finally.
  const roleCases = [
    { role: 'ustadz', menus: ['Dashboard', 'Academic', 'Tahfidz', 'Boarding', 'Finance', 'LMS', 'Communications', 'Library'] },
    { role: 'santri', menus: ['Dashboard', 'Academic', 'Tahfidz', 'Boarding', 'LMS', 'CBT', 'Library'] },
    { role: 'wali_santri', menus: ['Dashboard', 'Academic', 'Tahfidz', 'Boarding', 'Finance', 'Communications'] },
    { role: 'pegawai', scope: 'hris', menus: ['HCM'], permissions: { hris: true, 'hris.tab.employees': true } },
    { role: 'pegawai', scope: 'cooperative', menus: ['Canteen'], permissions: { cooperative: true, 'cooperative.tab.pos': true } },
    { role: 'pegawai', scope: 'laundry', menus: ['Laundry'], permissions: { laundry: true, 'laundry.tab.orders': true } },
    { role: 'pegawai', scope: 'donation', menus: ['ZIZWAF'], permissions: { donation: true, 'donation.tab.transactions': true } },
  ];
  for (const [index, roleCase] of roleCases.entries()) {
    const roleEmail = 'navigation-' + roleCase.role + '-' + index + '-' + tenantId + '@example.test';
    const rolePassword = 'Uat-' + randomUUID() + '-Aa1!';
    const created = await admin.auth.admin.createUser({ email: roleEmail, password: rolePassword, email_confirm: true });
    if (created.error || !created.data.user) throw new Error('Synthetic role account creation failed.');
    const roleId = created.data.user.id;
    roleAuthIds.push(roleId);
    const inserted = await admin.from('profiles').insert({ user_id: roleId, tenant_id: tenantId, email: roleEmail,
      display_name: 'UAT Navigasi ' + roleCase.role, role: roleCase.role, status: 'active',
      module_permissions: roleCase.permissions || {} });
    if (inserted.error) throw new Error('Synthetic role profile creation failed.');
    roleProfileIds.push(roleId);
    // Clear only the isolated Chrome profile created by this test.
    await command('Storage.clearDataForOrigin', { origin: new URL(origin).origin, storageTypes: 'all' });
    await command('Page.navigate', { url: origin + '?uatRole=' + index });
    await click('Masuk ke Sistem');
    await waitFor(() => evaluate('Boolean(document.querySelector("#login-email"))'), 'Role login form missing.');
    for (const [selector, value] of [['#login-email', roleEmail], ['#login-password', rolePassword]]) {
      await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()');
      await command('Input.insertText', { text: value });
    }
    await click('Masuk');
    await waitFor(() => evaluate('Boolean(document.querySelector(".erp-sidebar-panel"))'), 'Role dashboard missing: ' + roleCase.role);
    const actual = await evaluate('Array.from(document.querySelectorAll(".erp-sidebar-panel button.erp-sidebar-item")).map(b => b.textContent.trim()).filter(Boolean).sort()');
    assert.deepEqual(actual, [...roleCase.menus].sort(), 'Sidebar boundary mismatch for ' + roleCase.role + '/' + (roleCase.scope || 'baseline'));
  }
  if (moduleFailures.length) throw new Error(`Navigation UAT found ${moduleFailures.length} module failure(s):\n${moduleFailures.join('\n')}`);
  console.log('Role sidebar UAT passed for ' + roleCases.length + ' synthetic role scopes.');
  console.log(`Browser navigation UAT passed (${target}) for ${labels.length + (target === 'local' ? 1 : 0)} modules and ${tabsChecked} visible standard tabs.`);
} catch (error) {
  testFailure = error;
  throw error;
} finally {
  socket?.close();
  const browserStopped = await stopChild(browser);
  await stopChild(server);
  try {
    if (tenantCreated || profileCreated) await isolateSyntheticTenantFixture(admin, {
      tenantIds: tenantCreated ? [tenantId] : [], userIds: [...(profileCreated ? [userId] : []), ...roleProfileIds],
    });
  } finally {
    for (const id of roleAuthIds.filter((id) => !roleProfileIds.includes(id))) {
      const result = await admin.auth.admin.updateUserById(id, { ban_duration: '876600h' });
      if (result.error) throw new Error('Synthetic role Auth isolation failed.');
    }
    if (userId && !profileCreated) {
      const result = await admin.auth.admin.updateUserById(userId, { ban_duration: '876600h' });
      if (result.error) throw new Error('Synthetic Auth isolation failed.');
    }
    if (profileDir) {
      await delay(800);
      const resolved = path.resolve(profileDir);
      assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
      assert.ok(path.basename(resolved).startsWith('erp4-nav-browser-'));
      if (!browserStopped) {
        const message = 'Edge did not exit; the isolated temporary profile was left intact for cleanup.';
        if (testFailure) console.error(message); else throw new Error(message);
      } else {
        try { rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
        catch (error) {
          if (process.platform === 'win32' && error?.code === 'EPERM')
            console.warn('Windows sandbox retained the isolated Edge profile under the system temp directory.');
          else if (testFailure) console.error('Temporary Edge profile cleanup failed after the UAT error.');
          else throw error;
        }
      }
    }
  }
}
