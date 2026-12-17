import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Explicitly opt-in VQE-only test. Audit rows remain in suspended synthetic tenants.
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assert.equal(target, 'staging', 'This test requires explicitly enabled VQE staging.');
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
  const tenant = await admin.from('tenants').insert({ id, slug: `health-uat-${suffix}`,
    name: 'UAT UKS Sintetis', status: 'active' });
  if (tenant.error) throw new Error('Synthetic tenant creation failed.');
  tenantIds.push(id);
  const email = `health-${suffix}@example.test`;
  const password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: id, email,
    display_name: 'Admin UAT UKS', role: 'admin', status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  const auth = createClient(url, anonKey, options);
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Synthetic login failed.');
  return { id, uid, token: login.data.session.access_token };
}

async function makeStudent(tenant) {
  const suffix = tenant.id.slice(0, 8);
  const grade = await admin.from('tenant_reference_items').insert({ tenant_id: tenant.id,
    domain: 'academic_grade_level', code: `UAT-${suffix}`, name: 'VII', description: 'Jenjang UAT UKS',
    status: 'active', nis_grade_code: '07', created_by_user_id: tenant.uid, updated_by_user_id: tenant.uid,
  }).select('id').single();
  if (grade.error) throw new Error('Synthetic grade creation failed.');
  const identity = () => ({ nik_ciphertext: `\\x${randomBytes(44).toString('hex')}`,
    nik_fingerprint: `\\x${randomBytes(32).toString('hex')}` });
  const candidateId = randomUUID();
  const studentId = randomUUID();
  const candidate = await admin.from('candidates').insert({ id: candidateId, tenant_id: tenant.id,
    registration_id: `UAT-${suffix}`, name: 'Santri UAT UKS', grade: 'VII',
    grade_level_reference_id: grade.data.id, ...identity() });
  if (candidate.error) throw new Error('Synthetic candidate creation failed.');
  const student = await admin.from('students').insert({ id: studentId, tenant_id: tenant.id,
    source_candidate_id: candidateId, nis: String(randomInt(1000000000, 2000000000)),
    name: 'Santri UAT UKS', gender: 'L', grade: 'VII', grade_level_reference_id: grade.data.id,
    status: 'Active', ...identity() });
  if (student.error) throw new Error('Synthetic student creation failed.');
  return studentId;
}

async function makeReference(tenant, domain, name) {
  const reference = await admin.from('tenant_reference_items').insert({ tenant_id: tenant.id, domain,
    code: `UAT-${randomUUID().slice(0, 8)}`, name, description: 'Referensi sintetis pengujian UKS.',
    status: 'active', created_by_user_id: tenant.uid, updated_by_user_id: tenant.uid,
  }).select('id').single();
  if (reference.error) throw new Error('Synthetic reference creation failed.');
  return reference.data.id;
}

try {
  const owner = await makeTenant();
  const other = await makeTenant();
  const studentId = await makeStudent(owner);
  const categoryReferenceId = await makeReference(owner, 'healthcare_medicine_category', 'Kategori UAT UKS');
  const unitReferenceId = await makeReference(owner, 'healthcare_medicine_unit', 'Satuan UAT UKS');
  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: process.cwd(), windowsHide: true,
    stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_HEALTHCARE_RUNTIME_ENABLED: 'true' } });
  const deadline = Date.now() + 60000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/healthcare/snapshot');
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

  const record = { studentId, bloodType: 'O', heightCm: 150, weightKg: 45,
    allergies: 'Data sintetis', chronicConditions: '', lastCheck: '2026-11-20' };
  const saved = await json(await request('/api/healthcare/records', owner.token, 'POST', record), 201, 'Record saved.');
  assert.ok(saved.id);
  const updated = await json(await request('/api/healthcare/records', owner.token, 'POST',
    { ...record, weightKg: 46 }), 201, 'Record updated.');
  assert.equal(updated.id, saved.id);
  await denied(await request('/api/healthcare/records', other.token, 'POST', record), 'Cross-tenant record rejected.');

  const visit = { studentId, clientRequestId: randomUUID(), visitDate: '2026-11-20', visitTime: '09:00',
    complaint: 'Keluhan sintetis', temperatureC: 36.5, diagnosis: '', actionTaken: '', status: 'monitoring' };
  const createdVisit = await json(await request('/api/healthcare/visits', owner.token, 'POST', visit), 201, 'Visit saved.');
  const replayVisit = await json(await request('/api/healthcare/visits', owner.token, 'POST', visit), 201, 'Visit replay.');
  assert.ok(createdVisit.id && replayVisit.id === createdVisit.id && replayVisit.alreadyApplied);
  await denied(await request('/api/healthcare/visits', owner.token, 'POST',
    { ...visit, complaint: 'Isi berbeda' }), 'Changed visit request rejected.', 409);

  const medicine = { clientRequestId: randomUUID(), name: 'Persediaan UAT UKS', categoryReferenceId,
    unitReferenceId, initialStock: 10, minStock: 2, expiresOn: '2028-01-01' };
  const createdMedicine = await json(await request('/api/healthcare/medicines', owner.token, 'POST', medicine), 201, 'Medicine saved.');
  const replayMedicine = await json(await request('/api/healthcare/medicines', owner.token, 'POST', medicine), 201, 'Medicine replay.');
  assert.ok(createdMedicine.id && replayMedicine.id === createdMedicine.id && replayMedicine.alreadyApplied);
  await denied(await request('/api/healthcare/medicines', owner.token, 'POST',
    { ...medicine, initialStock: 11 }), 'Changed medicine request rejected.', 409);
  const adjustment = { medicineId: createdMedicine.id, requestId: randomUUID(), delta: -3, reason: 'Mutasi UAT' };
  await json(await request('/api/healthcare/stock-adjustments', owner.token, 'POST', adjustment), 201, 'Stock adjusted.');
  const replayAdjustment = await json(await request('/api/healthcare/stock-adjustments', owner.token, 'POST', adjustment), 201, 'Stock replay.');
  assert.equal(replayAdjustment.alreadyApplied, true);
  await denied(await request('/api/healthcare/stock-adjustments', owner.token, 'POST',
    { ...adjustment, delta: -4 }), 'Changed stock request rejected.', 409);
  await denied(await request('/api/healthcare/stock-adjustments', owner.token, 'POST',
    { ...adjustment, requestId: randomUUID(), delta: -99 }), 'Negative stock rejected.');
  await denied(await request('/api/healthcare/stock-adjustments', other.token, 'POST',
    { ...adjustment, requestId: randomUUID() }), 'Cross-tenant stock rejected.');

  const snapshot = await json(await request('/api/healthcare/snapshot', owner.token), 200, 'UKS snapshot.');
  assert.equal(snapshot.records.find((row) => row.student_id === studentId)?.weight_kg, 46);
  assert.ok(snapshot.visits.some((row) => row.id === createdVisit.id && row.student_id === studentId));
  const stock = snapshot.medicines.find((row) => row.id === createdMedicine.id);
  assert.ok(stock && stock.stock_quantity === 7 && stock.category_reference_id === categoryReferenceId
    && stock.unit_reference_id === unitReferenceId);
  assert.ok(snapshot.movements.some((row) => row.medicine_id === createdMedicine.id && row.quantity_delta === -3));
  const otherSnapshot = await json(await request('/api/healthcare/snapshot', other.token), 200, 'Other UKS snapshot.');
  assert.equal(otherSnapshot.records.length + otherSnapshot.visits.length + otherSnapshot.medicines.length, 0);
  const restricted = await admin.from('profiles').update({ module_permissions: { healthcare: false } })
    .eq('tenant_id', owner.id).eq('user_id', owner.uid);
  if (restricted.error) throw new Error('Synthetic permission update failed.');
  await denied(await request('/api/healthcare/records', owner.token, 'POST', record), 'Revoked UKS permission rejected.', 403);
  console.log('VQE UKS UAT passed: records, visits, references, stock, replay and tenant permissions.');
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}
