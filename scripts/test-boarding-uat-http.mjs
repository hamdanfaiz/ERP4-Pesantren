import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Explicit staging opt-in. Isolate synthetic tenants and accounts even on failure.
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assert.equal(target, 'staging');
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
  const result = await admin.from('tenants').insert({ id, slug: 'boarding-uat-' + id.slice(0, 12),
    name: 'UAT Asrama Sintetis', status: 'active' });
  if (result.error) throw new Error('Synthetic tenant creation failed.');
  tenantIds.push(id);
  return { id };
}

async function makeAccount(tenant, role, studentId) {
  const email = 'boarding-' + randomUUID().slice(0, 12) + '@example.test';
  const password = 'Uat-' + randomUUID() + '-Aa1!';
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenant.id, email,
    display_name: 'UAT Asrama ' + role, role, status: 'active', module_permissions: {},
    ...(studentId ? { linked_santri_id: studentId } : {}) });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  const auth = createClient(url, anonKey, options);
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Synthetic login failed.');
  return { uid, token: login.data.session.access_token };
}

async function makeStudent(tenant, gradeId) {
  const id = randomUUID();
  const candidateId = randomUUID();
  const identity = () => ({ nik_ciphertext: '\\x' + randomBytes(44).toString('hex'),
    nik_fingerprint: '\\x' + randomBytes(32).toString('hex') });
  const candidate = await admin.from('candidates').insert({ id: candidateId, tenant_id: tenant.id,
    registration_id: 'UAT-' + randomUUID().slice(0, 8), name: 'Santri UAT Asrama', grade: 'VII',
    grade_level_reference_id: gradeId, ...identity() });
  if (candidate.error) throw new Error('Synthetic candidate creation failed (' + candidate.error.code + ').');
  const result = await admin.from('students').insert({ id, tenant_id: tenant.id,
    source_candidate_id: candidateId, nis: String(randomInt(1000000000, 2000000000)), name: 'Santri UAT Asrama', gender: 'L',
    grade: 'VII', grade_level_reference_id: gradeId, status: 'Active', ...identity() });
  if (result.error) throw new Error('Synthetic student creation failed (' + result.error.code + ').');
  return id;
}

try {
  const tenant = await makeTenant();
  const owner = await makeAccount(tenant, 'admin');
  const grade = await admin.from('tenant_reference_items').insert({ tenant_id: tenant.id,
    domain: 'academic_grade_level', code: 'UAT-' + randomUUID().slice(0, 8), name: 'VII', description: 'Referensi sintetis',
    status: 'active', nis_grade_code: '07', created_by_user_id: owner.uid, updated_by_user_id: owner.uid }).select('id').single();
  if (grade.error || !grade.data) throw new Error('Synthetic grade creation failed.');
  const studentId = await makeStudent(tenant, grade.data.id);
  const peerId = await makeStudent(tenant, grade.data.id);
  const student = await makeAccount(tenant, 'santri', studentId);
  const peer = await makeAccount(tenant, 'santri', peerId);
  const other = await makeTenant();
  const otherAdmin = await makeAccount(other, 'admin');
  const port = await availablePort();
  const origin = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(), windowsHide: true, stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true', SUPABASE_BOARDING_RUNTIME_ENABLED: 'true',
      SUPABASE_BOARDING_PERMITS_RUNTIME_ENABLED: 'true', SUPABASE_BOARDING_DISCIPLINE_RUNTIME_ENABLED: 'true',
      SUPABASE_BOARDING_ATTENDANCE_RUNTIME_ENABLED: 'true', SUPABASE_BOARDING_ASSIGNMENTS_RUNTIME_ENABLED: 'true',
      SUPABASE_BOARDING_FACILITY_OPS_RUNTIME_ENABLED: 'true' },
  });
  const deadline = Date.now() + 60000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/boarding/permits');
      ready = response.status === 401;
      await response.body?.cancel();
      if (ready) break;
    } catch { /* Wait for the local server. */ }
    await delay(250);
  }
  assert.ok(ready, 'Local boarding test server did not start.');

  async function request(path, token, method = 'GET', body) {
    return fetch(origin + path, { method, redirect: 'error', headers: { Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  async function json(response, status, label) {
    if (response.status !== status) {
      const body = await response.json().catch(() => ({}));
      const message = String(body.error || body.code || '').replace(/[^\p{L}\p{N} .,_-]/gu, '').slice(0, 160);
      throw new Error(label + ' HTTP ' + response.status + ' ' + message);
    }
    return response.json();
  }
  async function denied(response, status, label) {
    assert.equal(response.status, status, label);
    await response.body?.cancel();
  }
  async function structure(category, record) {
    const result = await json(await request('/api/master-data/structures/' + encodeURIComponent(category), owner.token,
      'POST', { record }), 201, 'Structure created: ' + category);
    assert.ok(result.record?.id, 'Structure ID returned.');
    return result.record.id;
  }
  const building = await structure('Gedung', { name: 'Gedung UAT Asrama', genderRestriction: 'Putra', status: 'Active' });
  const room = await structure('Kamar', { name: 'Kamar UAT Asrama', parentId: building, capacity: 10, genderRestriction: 'Putra', status: 'Active' });
  const roomPath = '/api/boarding/students/' + studentId + '/room';
  await json(await request(roomPath, owner.token, 'PUT', { roomId: room, buildingId: building }), 200, 'Room assigned.');
  await denied(await request(roomPath, student.token, 'PUT', { roomId: room, buildingId: building }), 403, 'Student cannot assign rooms.');
  await denied(await request(roomPath, otherAdmin.token, 'PUT', { roomId: room, buildingId: building }), 404, 'Foreign student rejected.');
  const roomSnapshot = await json(await request('/api/boarding/snapshot', owner.token), 200, 'Room report source read.');
  assert.ok(roomSnapshot.structures.some(row => row.id === room && row.category === 'Kamar' && Number(row.capacity) === 10));
  assert.ok(roomSnapshot.students.some(row => row.supabaseId === studentId && row.roomId === room));
  const foreignSnapshot = await json(await request('/api/boarding/snapshot', otherAdmin.token), 200, 'Other room report source read.');
  assert.ok(!foreignSnapshot.structures.some(row => row.id === room)
    && !foreignSnapshot.students.some(row => row.supabaseId === studentId), 'Room report source isolates tenants.');
  const history = await json(await request('/api/master-data/students/' + studentId + '/room-history', owner.token), 200, 'Room history read.');
  assert.ok(history.records.some((row) => row.eventType === 'assigned' && row.roomName === 'Kamar UAT Asrama'
    && row.buildingName === 'Gedung UAT Asrama'), 'Room assignment history recorded.');

  const permit = { studentId, type: 'Pulang', reason: 'UAT sintetis', startDate: '2026-12-15', endDate: '2026-12-16', returnTime: '17:00', clientRequestId: randomUUID() };
  const offlineScope = { tenantId: tenant.id, actorId: student.uid };
  await denied(await request('/api/boarding/permits', student.token, 'POST', { ...permit,
    offlineScope: { ...offlineScope, actorId: peer.uid } }), 403, 'Foreign offline actor rejected.');
  await denied(await request('/api/boarding/permits', student.token, 'POST', { ...permit,
    offlineScope: { ...offlineScope, tenantId: other.id } }), 403, 'Foreign offline tenant rejected.');
  const p = await json(await request('/api/boarding/permits', student.token, 'POST', { ...permit, offlineScope }), 201, 'Permit requested.');
  const replay = await json(await request('/api/boarding/permits', student.token, 'POST', { ...permit, offlineScope }), 200, 'Permit replayed.');
  assert.ok(p.permitId && replay.permitId === p.permitId && replay.alreadyApplied);
  await denied(await request('/api/boarding/permits', student.token, 'POST', { ...permit, returnTime: '18:00' }), 409, 'Changed return time rejected on replay.');
  await denied(await request('/api/boarding/permits', student.token, 'POST', { ...permit, returnTime: '25:00', clientRequestId: randomUUID() }), 400, 'Invalid return time rejected.');
  await denied(await request('/api/boarding/permits', student.token, 'POST', { ...permit, studentId: peerId, clientRequestId: randomUUID() }), 403, 'Peer permit rejected.');
  await denied(await request('/api/boarding/permits/' + p.permitId + '/status', student.token, 'POST', { status: 'Pending Keamanan', clientRequestId: randomUUID() }), 403, 'Student cannot process permits.');
  await denied(await request('/api/boarding/permits/' + p.permitId + '/status', owner.token, 'POST', { status: 'Approved', clientRequestId: randomUUID() }), 409, 'Skipped permit stage rejected.');
  for (const status of ['Pending Keamanan', 'Approved', 'Active', 'Returned']) {
    const change = { status, clientRequestId: randomUUID() };
    const updated = await json(await request('/api/boarding/permits/' + p.permitId + '/status', owner.token, 'POST', change), 200, 'Permit transition.');
    assert.equal(updated.status, status);
    const again = await json(await request('/api/boarding/permits/' + p.permitId + '/status', owner.token, 'POST', change), 200, 'Transition replayed.');
    assert.equal(again.alreadyApplied, true);
  }
  const returned = await json(await request('/api/boarding/permits', student.token), 200, 'Permit timing read.');
  const timed = returned.permits.find((row) => row.id === p.permitId);
  assert.ok(timed?.expectedReturnAt && timed.exitedAt && timed.returnedAt);
  assert.ok(Date.parse(timed.returnedAt) >= Date.parse(timed.exitedAt));
  const peerPermits = await json(await request('/api/boarding/permits', peer.token), 200, 'Peer permits read.');
  assert.ok(!peerPermits.permits.some((row) => row.id === p.permitId), 'Peer cannot see permit.');

  const attendance = { studentId, attendanceDate: '2026-12-15', status: 'Hadir', clientRequestId: randomUUID() };
  const marked = await json(await request('/api/boarding/attendance', owner.token, 'POST', attendance), 200, 'Attendance saved.');
  const markedAgain = await json(await request('/api/boarding/attendance', owner.token, 'POST', attendance), 200, 'Attendance replayed.');
  assert.ok(marked.recordId && markedAgain.recordId === marked.recordId && markedAgain.alreadyApplied);
  await denied(await request('/api/boarding/attendance', student.token, 'POST', attendance), 403, 'Student cannot mark attendance.');
  const day = await json(await request('/api/boarding/attendance?date=2026-12-15', owner.token), 200, 'Attendance read back.');
  assert.equal(day.records.find((row) => row.studentId === studentId)?.status, 'Hadir');

  const incident = { studentId, offense: 'Catatan UAT', category: 'Ringan', points: 5, incidentDate: '2026-12-15', clientRequestId: randomUUID() };
  const scopedIncident = { ...incident, offlineScope: { tenantId: tenant.id, actorId: owner.uid } };
  await denied(await request('/api/boarding/discipline', owner.token, 'POST', {
    ...scopedIncident, offlineScope: { tenantId: other.id, actorId: owner.uid },
  }), 403, 'Discipline rejects another tenant queue.');
  await denied(await request('/api/boarding/discipline', owner.token, 'POST', {
    ...scopedIncident, offlineScope: { tenantId: tenant.id, actorId: student.uid },
  }), 403, 'Discipline rejects another actor queue.');
  const recorded = await json(await request('/api/boarding/discipline', owner.token, 'POST', scopedIncident), 201, 'Discipline recorded.');
  const incidentAgain = await json(await request('/api/boarding/discipline', owner.token, 'POST', scopedIncident), 200, 'Discipline replayed.');
  assert.ok(recorded.incidentId && incidentAgain.incidentId === recorded.incidentId && incidentAgain.alreadyApplied);
  await denied(await request('/api/boarding/discipline', owner.token, 'POST', {
    ...scopedIncident, offense: 'Catatan UAT berbeda',
  }), 409, 'Discipline rejects conflicting replay.');
  await denied(await request('/api/boarding/discipline', student.token, 'POST', incident), 403, 'Student cannot record discipline.');
  const resolved = await json(await request('/api/boarding/discipline/' + recorded.incidentId + '/resolve', owner.token, 'POST', { clientRequestId: randomUUID() }), 200, 'Discipline resolved.');
  assert.equal(resolved.resolved, true);
  const incidents = await json(await request('/api/boarding/discipline', owner.token), 200, 'Discipline read back.');
  assert.equal(incidents.incidents.find((row) => row.id === recorded.incidentId)?.resolved, true);

  const ticket = { roomId: room, issue: 'Lampu UAT', description: 'Laporan sintetis', priority: 'Medium', clientRequestId: randomUUID() };
  const ticketCreated = await json(await request('/api/boarding/facility-ops/tickets', student.token, 'POST', ticket), 201, 'Ticket created.');
  const ticketAgain = await json(await request('/api/boarding/facility-ops/tickets', student.token, 'POST', ticket), 200, 'Ticket replayed.');
  assert.ok(ticketCreated.ticketId && ticketAgain.ticketId === ticketCreated.ticketId && ticketAgain.alreadyApplied);
  await denied(await request('/api/boarding/facility-ops/tickets', peer.token, 'POST', { ...ticket, clientRequestId: randomUUID() }), 403, 'Unassigned room rejected.');
  await denied(await request('/api/boarding/facility-ops/tickets/' + ticketCreated.ticketId + '/resolve', student.token, 'POST', { clientRequestId: randomUUID() }), 403, 'Student cannot resolve ticket.');
  const closed = await json(await request('/api/boarding/facility-ops/tickets/' + ticketCreated.ticketId + '/resolve', owner.token, 'POST', { clientRequestId: randomUUID() }), 200, 'Ticket resolved.');
  assert.equal(closed.status, 'Resolved');
  const audit = { roomId: room, date: '2026-12-15', score: 85, notes: 'Audit sintetis', clientRequestId: randomUUID() };
  const auditCreated = await json(await request('/api/boarding/facility-ops/audits', owner.token, 'POST', audit), 201, 'Cleanliness audit saved.');
  assert.ok(auditCreated.auditId);
  const facility = await json(await request('/api/boarding/facility-ops', owner.token), 200, 'Facility data read back.');
  assert.ok(facility.audits.some((row) => row.id === auditCreated.auditId && row.score === 85));
  assert.ok(facility.tickets.some((row) => row.id === ticketCreated.ticketId && row.status === 'Resolved'));
  const otherFacility = await json(await request('/api/boarding/facility-ops', otherAdmin.token), 200, 'Other tenant read.');
  assert.equal(otherFacility.tickets.length, 0);
  console.log('VQE boarding UAT passed: room history, permits, attendance, discipline, facility and isolation.');
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}

