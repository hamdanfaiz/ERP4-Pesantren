import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Explicitly opt-in VQE-only test. Audit rows remain in suspended synthetic tenants.
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assertSyntheticUatTarget(target, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
const tenantIds = [];
const userIds = [];
let server;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function makeTenant() {
  const id = randomUUID();
  const suffix = id.slice(0, 12);
  const tenant = await admin.from('tenants').insert({ id, slug: `tahsin-uat-${suffix}`,
    name: 'UAT Tahsin Sintetis', status: 'active' });
  if (tenant.error) throw new Error('Synthetic tenant creation failed.');
  tenantIds.push(id);
  const email = `tahsin-${suffix}@example.test`;
  const password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: id, email,
    display_name: 'Admin UAT Tahsin', role: 'admin', status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  const auth = createClient(url, anonKey, options);
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Synthetic login failed.');
  return { id, uid, token: login.data.session.access_token };
}

async function makeStudent(tenant) {
  const suffix = tenant.id.slice(0, 8);
  const grade = await admin.from('tenant_reference_items').insert({ tenant_id: tenant.id,
    domain: 'academic_grade_level', code: `UAT-${suffix}`, name: 'VII', description: 'Jenjang UAT Tahsin',
    status: 'active', nis_grade_code: '07', created_by_user_id: tenant.uid, updated_by_user_id: tenant.uid,
  }).select('id').single();
  if (grade.error) throw new Error('Synthetic grade creation failed.');
  const classId = 'K-' + suffix;
  const roomId = 'R-' + suffix;
  const references = await admin.from('master_data_records').insert([
    { tenant_id: tenant.id, category: 'Kelas', id: classId, name: 'Kelas UAT', grade: 'VII', grade_level_reference_id: grade.data.id },
    { tenant_id: tenant.id, category: 'Kamar', id: roomId, name: 'Kamar UAT', capacity: 10 },
  ]);
  if (references.error) throw new Error('Synthetic class creation failed.');
  const identity = () => ({ nik_ciphertext: `\\x${randomBytes(44).toString('hex')}`,
    nik_fingerprint: `\\x${randomBytes(32).toString('hex')}` });
  const candidateId = randomUUID();
  const studentId = randomUUID();
  const candidate = await admin.from('candidates').insert({ id: candidateId, tenant_id: tenant.id,
    registration_id: `UAT-${suffix}`, name: 'Santri UAT Tahsin', grade: 'VII',
    grade_level_reference_id: grade.data.id, ...identity() });
  if (candidate.error) throw new Error('Synthetic candidate creation failed.');
  const student = await admin.from('students').insert({ id: studentId, tenant_id: tenant.id,
    source_candidate_id: candidateId, nis: String(randomInt(1000000000, 2000000000)),
    name: 'Santri UAT Tahsin', gender: 'L', grade: 'VII', grade_level_reference_id: grade.data.id,
    class_id: classId, room_id: roomId, status: 'Active', ...identity() });
  if (student.error) throw new Error('Synthetic student creation failed.');
  return { studentId, gradeId: grade.data.id, classId };
}


async function makeAccount(tenant, role, linkedSantriId) {
  const suffix = randomUUID().slice(0, 12);
  const email = `tahsin-${suffix}@example.test`;
  const password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenant.id, email,
    display_name: `UAT Tahsin ${role}`, role, status: 'active', module_permissions: {},
    ...(linkedSantriId ? { linked_santri_id: linkedSantriId } : {}) });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  const auth = createClient(url, anonKey, options);
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Synthetic login failed.');
  return { uid, token: login.data.session.access_token };
}


try {
  const owner = await makeTenant();
  const teacher = await makeAccount(owner, 'ustadz');
  const { studentId, gradeId, classId } = await makeStudent(owner);
  const learner = await makeAccount(owner, 'santri', studentId);
  const other = await makeTenant();
  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: process.cwd(), windowsHide: true,
    stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_TAHFIDZ_RUNTIME_ENABLED: 'true' } });
  const deadline = Date.now() + 60000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/tahfidz/tahsin');
      ready = response.status === 401;
      await response.body?.cancel();
      if (ready) break;
    } catch { /* Wait for the local server. */ }
    await delay(250);
  }
  assert.ok(ready, 'Local test server did not start.');

  async function request(route, token, method = 'GET', body) {
    return fetch(origin + route, { method, redirect: 'error', headers: {
      Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  async function json(response, status, label) {
    assert.equal(response.status, status, label);
    return response.json();
  }
  async function denied(response, label, status) {
    assert.ok(response.status >= 400 && response.status < 500, label);
    if (status) assert.equal(response.status, status, label);
    await response.body?.cancel();
  }

  const groupId = randomUUID();
  const group = await admin.from('tahfidz_halaqahs').insert({ id: groupId, tenant_id: owner.id,
    name: 'Halaqah Tahsin UAT', ustadz_user_id: teacher.uid, ustadz_name: 'Ustadz UAT', status: 'active' });
  assert.equal(group.error, null, 'Synthetic group creation.');
  const membership = await admin.from('tahfidz_memberships').insert({ tenant_id: owner.id,
    halaqah_id: groupId, student_id: studentId, starts_on: '2026-01-01', status: 'active' });
  assert.equal(membership.error, null, 'Synthetic membership creation.');
  const payload = { studentId, halaqahId: groupId, bookCode: 'iqra', volume: 2, pageStart: 3, pageEnd: 5,
    result: 'lanjut', performedAt: new Date().toISOString(), clientRequestId: randomUUID() };
  const replies = await Promise.all([1, 2].map(async () => {
    const response = await request('/api/tahfidz/tahsin', teacher.token, 'POST', payload);
    if (![200, 201].includes(response.status)) {
      const problem = await response.json().catch(() => ({}));
      throw new Error('Concurrent save failed: ' + response.status + ' ' + String(problem.error || '').slice(0, 180));
    }
    return response.json();
  }));
  assert.equal(replies[0].recordId, replies[1].recordId);
  assert.deepEqual(replies.map(row => row.alreadyRecorded).sort(), [false, true]);
  const scopedReplay = { ...payload, offlineScope: { tenantId: owner.id, actorId: teacher.uid } };
  const replay = await json(await request('/api/tahfidz/tahsin', teacher.token, 'POST', scopedReplay), 200, 'Scoped replay.');
  assert.equal(replay.recordId, replies[0].recordId);
  await denied(await request('/api/tahfidz/tahsin', teacher.token, 'POST', {
    ...scopedReplay, offlineScope: { tenantId: other.id, actorId: teacher.uid },
  }), 'Wrong offline tenant denied.', 403);
  await denied(await request('/api/tahfidz/tahsin', teacher.token, 'POST', {
    ...scopedReplay, offlineScope: { tenantId: owner.id, actorId: learner.uid },
  }), 'Wrong offline actor denied.', 403);
  await denied(await request('/api/tahfidz/tahsin', teacher.token, 'POST', { ...payload, pageEnd: 6 }), 'Conflicting replay.', 409);
  await denied(await request('/api/tahfidz/tahsin', learner.token, 'POST', payload), 'Student write denied.', 403);
  await denied(await request('/api/tahfidz/tahsin', other.token, 'POST', payload), 'Cross-tenant write denied.');
  await denied(await request('/api/tahfidz/tahsin', teacher.token, 'POST', { ...payload, pageEnd: 2 }), 'Invalid pages.', 400);
  const own = await json(await request('/api/tahfidz/tahsin', learner.token), 200, 'Student read.');
  assert.equal(own.records.length, 1);
  assert.equal(own.records[0].id, replies[0].recordId);
  const foreign = await json(await request('/api/tahfidz/tahsin', other.token), 200, 'Other tenant read.');
  assert.equal(foreign.records.length, 0);
  const memorization = await admin.from('tahfidz_records').select('id', { count: 'exact', head: true }).eq('tenant_id', owner.id);
  assert.equal(memorization.error, null);
  assert.equal(memorization.count, 0, 'Tahsin does not affect memorization.');
  console.log('VQE Tahsin UAT passed: save, concurrent replay, permissions, isolation and separate memorization.');
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}
