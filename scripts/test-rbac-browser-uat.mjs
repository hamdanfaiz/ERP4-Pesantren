import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Synthetic browser UAT. Local CI requires explicit opt-in. VQE requires its existing staging opt-in. No user session is reused.
const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium',
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
    .map((dir) => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')),
].find((candidate) => candidate && existsSync(candidate));
assert.ok(chrome, 'Install Chrome or set CHROME_BIN.');
assert.equal(typeof WebSocket, 'function', 'Node.js 22 or newer is required.');
const requestedTarget = process.env.ERP4_SUPABASE_TEST_TARGET || 'local';
assert.ok(requestedTarget === 'staging' || (requestedTarget === 'local' && process.env.ERP4_RBAC_BROWSER_LOCAL_UAT === 'true'),
  'Browser UAT requires explicit local or staging opt-in.');
if (requestedTarget === 'local') {
  for (const file of ['.env', '.env.local', '.env.development', '.env.development.local']) {
    assert.ok(!existsSync(file), 'Use an isolated checkout without local environment files.');
  }
}
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assert.equal(target, requestedTarget, 'Browser UAT target changed unexpectedly.');
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tenantId = randomUUID();
let tenantCreated = false;
const authIds = [];
const profileIds = [];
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

async function connectPage(debugPort, origin, { email, password }) {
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
  // Inspect every permitted category through the same group controls used by the UI.
  const section = async (label, activate = false) => evaluate(`(async () => {
    const label = ${JSON.stringify(label)}, activate = ${JSON.stringify(activate)};
    const visible = el => !!el && el.getClientRects().length > 0;
    const groupSelect = () => document.querySelector('main [data-erp-group-select]');
    const sectionSelect = () => Array.from(document.querySelectorAll('main [data-erp-section-select]')).find(visible);
    const groupButtons = () => Array.from(document.querySelectorAll('main [data-erp-section-groups] button')).filter(visible);
    const categoryButtons = () => Array.from(document.querySelectorAll('main .erp-section-navigation button')).filter(visible);
    const setSelect = (select, value) => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const groups = () => visible(groupSelect()) ? Array.from(groupSelect().options, o => o.textContent.trim())
      : groupButtons().map(b => b.textContent.trim());
    const currentGroup = () => visible(groupSelect()) ? groupSelect().selectedOptions[0]?.textContent.trim()
      : groupButtons().find(b => b.getAttribute('aria-pressed') === 'true')?.textContent.trim();
    const chooseGroup = name => {
      if (visible(groupSelect())) {
        const option = Array.from(groupSelect().options).find(o => o.textContent.trim() === name);
        if (option) setSelect(groupSelect(), option.value);
      } else groupButtons().find(b => b.textContent.trim() === name)?.click();
    };
    const currentCategory = () => visible(sectionSelect()) ? sectionSelect().selectedOptions[0]?.textContent.trim()
      : categoryButtons().find(b => b.getAttribute('aria-current') === 'page')?.textContent.trim();
    const chooseCategory = name => {
      if (visible(sectionSelect())) {
        const option = Array.from(sectionSelect().options).find(o => o.textContent.trim() === name);
        if (!option) return false;
        setSelect(sectionSelect(), option.value); return true;
      }
      const button = categoryButtons().find(b => b.textContent.trim() === name);
      if (!button) return false;
      button.click(); return true;
    };
    const pause = () => new Promise(resolve => setTimeout(resolve, 60));
    const originalGroup = currentGroup(), originalCategory = currentCategory();
    for (const group of groups()) {
      chooseGroup(group); await pause();
      if (currentCategory() === label || (visible(sectionSelect())
        ? Array.from(sectionSelect().options).some(o => o.textContent.trim() === label)
        : categoryButtons().some(b => b.textContent.trim() === label))) {
        if (activate) return chooseCategory(label);
        if (originalGroup) { chooseGroup(originalGroup); await pause(); }
        if (originalCategory) chooseCategory(originalCategory);
        return true;
      }
    }
    if (!groups().length && chooseCategory(label)) {
      if (!activate && originalCategory) chooseCategory(originalCategory);
      return true;
    }
    if (originalGroup) { chooseGroup(originalGroup); await pause(); }
    if (originalCategory) chooseCategory(originalCategory);
    return false;
  })()`);
  const hasSection = async label => await hasButton(label) || await section(label);
  const click = async (label) => {
    if (!(await hasButton(label)) && await section(label, true)) return;
    await waitFor(() => evaluate(`Boolean(${button(label)} && !(${button(label)}).disabled)`),
      `Button ${label} was not available.`, 25000);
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
  try {
    await click('Tahfidz');
  } catch {
    const state = await evaluate(`({ login: Boolean(document.querySelector('#login-email')),
      hasAlert: Boolean(document.querySelector('[role="alert"]')),
      menu: Array.from(document.querySelectorAll('button')).map(b => b.textContent.trim())
        .filter(t => ['Dashboard', 'Tahfidz', 'Masuk', 'Masuk ke Sistem', 'Users'].includes(t)) })`);
    throw new Error('Tahfidz navigation failed: ' + JSON.stringify(state));
  }
  await waitFor(() => hasSection('Riwayat Setoran'), 'Tahfidz sections did not load.');
  const notificationButton = 'document.querySelector(\'button[aria-label="Notifikasi"]\')';
  const hasNotifications = () => evaluate(`Boolean(${notificationButton})`);
  const clickNotifications = async () => {
    await waitFor(hasNotifications, 'Notification control was not available.');
    await evaluate(`${notificationButton}.click()`);
  };
  return { hasButton, hasSection, click, hasNotifications, clickNotifications, hasText: (value) => evaluate(`document.body.innerText.includes(${JSON.stringify(value)})`),
    hasHeading: (value) => evaluate(`Array.from(document.querySelectorAll('main h1')).some(h => h.textContent.trim() === ${JSON.stringify(value)})`),
    hasTableText: (value) => evaluate(`Array.from(document.querySelectorAll('td,th')).some(td => td.textContent.includes(${JSON.stringify(value)}))`), focus: async () => {
    await command('Page.bringToFront');
    await waitFor(() => evaluate('document.visibilityState === "visible"'), 'Browser tab did not become visible.');
    await evaluate('window.dispatchEvent(new Event("focus"))');
  }, close: async () => {
    socket.close();
    sockets.delete(socket);
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${targetInfo.id}`).catch(() => {});
  } };
}

async function createAccount(role) {
  const email = `rbac-${role}-${tenantId}@example.test`;
  const password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic account creation failed.');
  const uid = created.data.user.id;
  authIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenantId, email,
    display_name: `UAT ${role} Browser`, role, status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  profileIds.push(uid);
  return { uid, email, password };
}

async function createLearnerAndGuardian() {
  const learner = await createAccount('santri');
  const guardian = await createAccount('wali_santri');
  const suffix = tenantId.slice(0, 8);
  const candidateId = randomUUID();
  const studentId = randomUUID();
  const otherCandidateId = randomUUID();
  const otherStudentId = randomUUID();
  const guardianId = randomUUID();
  const grade = await admin.from('tenant_reference_items').insert({ tenant_id: tenantId,
    domain: 'academic_grade_level', code: `UAT-${suffix}`, name: 'VII', description: 'Jenjang UAT browser',
    status: 'active', nis_grade_code: '07', created_by_user_id: learner.uid, updated_by_user_id: learner.uid,
  }).select('id').single();
  if (grade.error) throw new Error('Synthetic grade creation failed.');
  const identity = () => ({ nik_ciphertext: `\\x${randomBytes(44).toString('hex')}`,
    nik_fingerprint: `\\x${randomBytes(32).toString('hex')}` });
  const candidate = await admin.from('candidates').insert({ id: candidateId, tenant_id: tenantId,
    registration_id: `UAT-${suffix}`, name: 'Santri UAT Browser', grade: 'VII',
    grade_level_reference_id: grade.data.id, ...identity() });
  if (candidate.error) throw new Error('Synthetic candidate creation failed.');
  const student = await admin.from('students').insert({ id: studentId, tenant_id: tenantId,
    source_candidate_id: candidateId, nis: String(randomInt(1000000000, 2000000000)),
    name: 'Santri UAT Browser', gender: 'L', grade: 'VII', grade_level_reference_id: grade.data.id,
    status: 'Active', ...identity() });
  if (student.error) throw new Error('Synthetic student creation failed.');
  const otherCandidate = await admin.from('candidates').insert({ id: otherCandidateId, tenant_id: tenantId,
    registration_id: `UAT-OTHER-${suffix}`, name: 'Santri Pembanding UAT', grade: 'VII',
    grade_level_reference_id: grade.data.id, ...identity() });
  if (otherCandidate.error) throw new Error('Synthetic comparison candidate creation failed.');
  const otherStudent = await admin.from('students').insert({ id: otherStudentId, tenant_id: tenantId,
    source_candidate_id: otherCandidateId, nis: String(randomInt(2000000000, 3000000000)),
    name: 'Santri Pembanding UAT', gender: 'L', grade: 'VII', grade_level_reference_id: grade.data.id,
    status: 'Active', ...identity() });
  if (otherStudent.error) throw new Error('Synthetic comparison student creation failed.');
  const link = await admin.from('profiles').update({ linked_santri_id: studentId })
    .eq('tenant_id', tenantId).eq('user_id', learner.uid);
  if (link.error) throw new Error('Synthetic student link failed.');
  const guardianRow = await admin.from('guardians').insert({ id: guardianId, tenant_id: tenantId,
    source_candidate_id: candidateId, name: 'Wali UAT Browser', phone: '080000000000', status: 'active' });
  if (guardianRow.error) throw new Error('Synthetic guardian creation failed.');
  const relations = await Promise.all([
    admin.from('guardian_students').insert({ tenant_id: tenantId, guardian_id: guardianId,
      student_id: studentId, relationship: 'Wali' }),
    admin.from('guardian_user_accounts').insert({ tenant_id: tenantId, guardian_id: guardianId,
      user_id: guardian.uid, status: 'active' }),
  ]);
  if (relations.some((result) => result.error)) throw new Error('Synthetic guardian relationship failed.');
  return { learner, guardian, studentId, otherStudentId };
}

async function verifyLearnerScope(account, studentId, otherStudentId, origin) {
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const session = await auth.auth.signInWithPassword({ email: account.email, password: account.password });
  if (session.error || !session.data.session) throw new Error('Synthetic scope login failed.');
  const headers = { Authorization: `Bearer ${session.data.session.access_token}` };
  try {
    const response = await fetch(new URL('/api/tahfidz/snapshot', origin), { headers });
    assert.equal(response.status, 200, 'Learner or guardian snapshot is readable.');
    const snapshot = await response.json();
    assert.ok(snapshot.roster.some((row) => row.id === studentId), 'Linked student is present.');
    assert.ok(snapshot.roster.every((row) => row.id !== otherStudentId && row.id === studentId),
      'Unlinked student is excluded.');
    const write = await fetch(new URL('/api/tahfidz/records', origin), { method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' }, body: '{"record":{}}' });
    assert.equal(write.status, 403, 'Learner or guardian cannot submit staff records.');
    await write.body?.cancel();
  } finally {
    await auth.auth.signOut({ scope: 'local' });
  }
}

async function createTahfidzRecord(teacher, studentId, origin) {
  const administrator = await createAccount('admin');
  const sessions = [];
  const login = async (account) => {
    const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await auth.auth.signInWithPassword({ email: account.email, password: account.password });
    if (result.error || !result.data.session) throw new Error('Synthetic record setup login failed.');
    sessions.push(auth);
    return { Authorization: `Bearer ${result.data.session.access_token}`, 'Content-Type': 'application/json' };
  };
  const post = async (route, headers, body) => {
    const response = await fetch(new URL(route, origin), { method: 'POST', headers, body: JSON.stringify(body) });
    assert.equal(response.status, 201, `Synthetic ${route} creation failed.`);
    return response.json();
  };
  try {
    const adminHeaders = await login(administrator);
    const teacherHeaders = await login(teacher);
    const halaqah = await post('/api/tahfidz/halaqahs', adminHeaders, { halaqah: {
      name: 'Halaqah UAT Browser', ustadzUserId: teacher.uid, schedule: 'Senin 08.00', room: 'Ruang UAT',
      dailyTargetPages: 1, status: 'active', clientRequestId: randomUUID(),
    } });
    await post('/api/tahfidz/memberships', adminHeaders, { membership: { studentId,
      halaqahId: halaqah.halaqahId, startsOn: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      clientRequestId: randomUUID(),
    } });
    await post('/api/tahfidz/records', teacherHeaders, { record: { studentId, halaqahId: halaqah.halaqahId,
      activityType: 'Ziyadah', surahName: 'Al-Baqarah', ayahRange: '1-5', fluencyGrade: 'A', tajweedGrade: 'A',
      notes: 'Catatan sintetis browser', performedAt: new Date().toISOString(), clientRequestId: randomUUID(),
    } });
  } finally {
    await Promise.all(sessions.map((auth) => auth.auth.signOut({ scope: 'local' })));
  }
  return administrator;
}

async function verifyRecorderProjection(teacher, studentId, expectedName, origin) {
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const session = await auth.auth.signInWithPassword({ email: teacher.email, password: teacher.password });
  if (session.error || !session.data.session) throw new Error('Synthetic projection login failed.');
  try {
    const response = await fetch(new URL('/api/tahfidz/snapshot', origin), {
      headers: { Authorization: `Bearer ${session.data.session.access_token}` },
    });
    assert.equal(response.status, 200, 'Teacher snapshot is readable.');
    const record = (await response.json()).records.find((row) => row.studentId === studentId);
    assert.ok(record, 'Synthetic record is present.');
    assert.equal(record.recordedByName, expectedName, 'Recorder projection follows field permission.');
  } finally {
    await auth.auth.signOut({ scope: 'local' });
  }
}

try {
  const tenant = await admin.from('tenants').insert({ id: tenantId,
    slug: `rbac-browser-${tenantId.slice(0, 12)}`, name: 'UAT Browser RBAC Sintetis', status: 'active' });
  if (tenant.error) throw new Error('Synthetic tenant creation failed.');
  tenantCreated = true;

  const appPort = await port();
  const origin = `http://127.0.0.1:${appPort}/`;
  const childEnv = target === 'local' ? Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !/^(?:VITE_)?SUPABASE_|^PII_/.test(key))) : process.env;
  server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
    cwd: process.cwd(), windowsHide: true, stdio: 'ignore', env: { ...childEnv,
      HOST: '127.0.0.1', PORT: String(appPort), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: anonKey,
      SUPABASE_TAHFIDZ_RUNTIME_ENABLED: 'true', VITE_SUPABASE_TAHFIDZ_RUNTIME_ENABLED: 'true',
      SUPABASE_DASHBOARD_RUNTIME_ENABLED: 'true', SUPABASE_COMMUNICATION_RUNTIME_ENABLED: 'true',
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

  const teacher = await createAccount('ustadz');
  const baseline = await connectPage(debugPort, origin, teacher);
  assert.equal(await baseline.hasSection('Pencapaian Tahfidz'), true, 'Default Ustadz permission shows the tab.');
  assert.equal(await baseline.hasButton('Input Setoran'), true, 'Default Ustadz permission shows the action.');
  const savePermissions = async (permissions) => {
    const update = await admin.from('profiles').update({ module_permissions: permissions })
      .eq('tenant_id', tenantId).eq('user_id', teacher.uid).select('module_permissions').single();
    assert.ok(!update.error, 'The staging permissions could not be saved.');
    assert.deepEqual(update.data.module_permissions, permissions, 'The staging permissions were not persisted.');
  };
  await savePermissions({ 'tahfidz.tab.badges': false, 'tahfidz.action.record-setoran': false });
  await baseline.focus();
  await waitFor(async () => !(await baseline.hasSection('Pencapaian Tahfidz'))
    && !(await baseline.hasButton('Input Setoran')) && await baseline.hasSection('Riwayat Setoran'),
  'The open session did not refresh its permissions on focus.');
  const restricted = await connectPage(debugPort, origin, teacher);
  assert.equal(await restricted.hasSection('Pencapaian Tahfidz'), false, 'The restricted tab must be hidden after login.');
  assert.equal(await restricted.hasButton('Input Setoran'), false, 'The restricted action must be hidden after login.');
  assert.equal(await restricted.hasSection('Riwayat Setoran'), true, 'An allowed tab must remain visible.');
  await restricted.close();
  await savePermissions({});
  await baseline.focus();
  await waitFor(async () => await baseline.hasSection('Pencapaian Tahfidz') && await baseline.hasButton('Input Setoran'),
    'The open session did not refresh restored permissions.');
  await baseline.close();
  const { learner, guardian, studentId, otherStudentId } = await createLearnerAndGuardian();
  const dashboardAdmin = await createTahfidzRecord(teacher, studentId, origin);
  const recorderName = 'UAT ustadz Browser';
  const dashboardPage = await connectPage(debugPort, origin, dashboardAdmin);
  await dashboardPage.click('Dashboard');
  await waitFor(() => dashboardPage.hasHeading('Dashboard'), 'Dashboard did not render.');
  await dashboardPage.click('Research Center');
  await dashboardPage.click('Capaian Tahfidz');
  await waitFor(() => dashboardPage.hasText('Tren hafalan per halaqah'), 'Tahfidz cohort analysis did not render.');
  await waitFor(() => dashboardPage.hasTableText('Halaqah UAT Browser'), 'Tahfidz cohort analysis did not show the synthetic group.');
  await waitFor(() => dashboardPage.hasTableText('Ayat baru tercatat'),
    'Tahfidz monthly details did not render.');
  assert.equal(await dashboardPage.hasTableText('Santri UAT Browser'), false, 'Cohort analysis must not expose individual students.');
  await dashboardPage.close();
  await verifyRecorderProjection(teacher, studentId, recorderName, origin);
  const messages = await admin.from('communication_direct_messages').insert([
    { tenant_id: tenantId, from_user_id: dashboardAdmin.uid, from_name: 'Admin UAT',
      to_user_id: teacher.uid, to_name: 'Ustadz UAT', body: 'Pesan masuk UAT Notifikasi', status: 'sent' },
    { tenant_id: tenantId, from_user_id: teacher.uid, from_name: 'Ustadz UAT',
      to_user_id: dashboardAdmin.uid, to_name: 'Admin UAT', body: 'Pesan keluar UAT Notifikasi', status: 'sent' },
  ]);
  assert.ok(!messages.error, 'Synthetic notification fixture could not be created.');
  const teacherRecords = await connectPage(debugPort, origin, teacher);
  await teacherRecords.clickNotifications();
  await waitFor(() => teacherRecords.hasText('Pesan masuk UAT Notifikasi'), 'Incoming notification did not render.');
  assert.equal(await teacherRecords.hasText('Pesan keluar UAT Notifikasi'), false, 'Outgoing messages are not incoming notifications.');
  await teacherRecords.click('Riwayat Setoran');
  await waitFor(() => teacherRecords.hasTableText(recorderName), 'Recorder name did not appear in the table.');
  await teacherRecords.close();
  await savePermissions({ 'tahfidz.field.recorded-by': false });
  await verifyRecorderProjection(teacher, studentId, '', origin);
  const redactedRecords = await connectPage(debugPort, origin, teacher);
  await redactedRecords.click('Riwayat Setoran');
  await waitFor(() => redactedRecords.hasTableText('Santri UAT Browser'), 'Restricted table did not load the record.');
  assert.equal(await redactedRecords.hasTableText(recorderName), false, 'Recorder name must be hidden in the table.');
  await redactedRecords.close();
  await savePermissions({});
  const learnerPage = await connectPage(debugPort, origin, learner);
  assert.equal(await learnerPage.hasNotifications(), false, 'Learners without communication access cannot open notifications.');
  assert.equal(await learnerPage.hasButton('Input Setoran'), false, 'Santri cannot record staff submissions.');
  assert.equal(await learnerPage.hasSection('Portal Wali Santri'), false, 'Santri cannot access the guardian tab.');
  assert.equal(await learnerPage.hasSection('Penilaian Antar-Santri'), true, 'Santri can access peer review.');
  await learnerPage.close();
  const guardianPage = await connectPage(debugPort, origin, guardian);
  assert.equal(await guardianPage.hasButton('Input Setoran'), false, 'Wali cannot record staff submissions.');
  assert.equal(await guardianPage.hasSection('Portal Wali Santri'), true, 'Wali can access the guardian tab.');
  assert.equal(await guardianPage.hasSection('Penilaian Antar-Santri'), false, 'Wali cannot access peer review.');
  await guardianPage.click('Portal Wali Santri');
  await waitFor(() => guardianPage.hasText('Santri UAT Browser'), 'Guardian portal did not display the linked student.');
  assert.equal(await guardianPage.hasText('Santri Pembanding UAT'), false, 'Guardian portal excludes unlinked students.');
  await guardianPage.close();
  await verifyLearnerScope(learner, studentId, otherStudentId, origin);
  await verifyLearnerScope(guardian, studentId, otherStudentId, origin);
  console.log(`Browser UAT passed (${target}): dashboard, Tahfidz cohort analysis, RBAC, focus refresh, linked roster and write denial.`);
} finally {
  for (const socket of sockets) socket.close();
  browser?.kill();
  server?.kill();
  try {
    if (profileIds.length || tenantCreated) await isolateSyntheticTenantFixture(admin, {
      tenantIds: tenantCreated ? [tenantId] : [], userIds: profileIds,
    });
  } finally {
    for (const uid of authIds.filter((id) => !profileIds.includes(id))) {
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
