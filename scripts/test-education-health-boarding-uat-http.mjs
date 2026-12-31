import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const safeCode = error => String(error?.code || error?.name || 'unknown').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);
async function portNumber() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}
async function insert(admin, table, rows) {
  const result = await admin.from(table).insert(rows);
  if (result.error) throw new Error('Fixture ' + table + ' failed (' + safeCode(result.error) + ').');
}
async function main() {
  const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
  assertSyntheticUatTarget(target, url);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, options);
  const tenantIds = [], userIds = [];
  let server, failure;
  try {
    async function createTenant() {
      const id = randomUUID();
      await insert(admin, 'tenants', { id, slug: 'education-uat-' + id.slice(0, 12), name: 'UAT domain sintetis', status: 'active' });
      tenantIds.push(id);
      return id;
    }
    async function createActor(tenantId, role, link = null) {
      const email = 'domain-uat-' + randomUUID() + '@example.test';
      const password = 'Uat-' + randomUUID() + '-Aa1!';
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error('Auth fixture failed (' + safeCode(created.error) + ').');
      const uid = created.data.user.id;
      userIds.push(uid);
      await insert(admin, 'profiles', { user_id: uid, tenant_id: tenantId, email, display_name: 'UAT ' + role,
        role, status: 'active', module_permissions: {}, ...(link ? { linked_santri_id: link.id, linked_santri_nis: link.nis, linked_santri_name: link.name } : {}) });
      const auth = createClient(url, anonKey, options);
      const signed = await auth.auth.signInWithPassword({ email, password });
      if (signed.error || !signed.data.session?.access_token) throw new Error('Fixture sign-in failed.');
      return { uid, token: signed.data.session.access_token };
    }
    const tenant = await createTenant();
    const foreignTenant = await createTenant();
    const manager = await createActor(tenant, 'admin');
    const teacher = await createActor(tenant, 'ustadz');
    const foreign = await createActor(foreignTenant, 'admin');
    const port = await portNumber();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true', SUPABASE_LMS_RUNTIME_ENABLED: 'true',
        SUPABASE_HEALTHCARE_RUNTIME_ENABLED: 'true', SUPABASE_BOARDING_RUNTIME_ENABLED: 'true',
        SUPABASE_BOARDING_PERMITS_RUNTIME_ENABLED: 'true', SUPABASE_BOARDING_ATTENDANCE_RUNTIME_ENABLED: 'true' },
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/lms/snapshot');
        ready = response.status === 401;
        await response.body?.cancel();
        if (ready) break;
      } catch {}
      await sleep(250);
    }
    if (!ready) throw new Error('Local UAT API did not start.');
    async function call(actor, path, body, status, method) {
      const response = await fetch(origin + path, { method: method || (body === undefined ? 'GET' : 'POST'),
        headers: { Authorization: 'Bearer ' + actor.token, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error' });
      const data = await response.json().catch(() => ({}));
      if (response.status !== status) throw new Error(path.split('?')[0] + ' expected ' + status + ' got ' + response.status
        + ' (' + String(data.code || data.error || '').replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 90) + ').');
      return data;
    }
    const ref = async (domain, code, name) => (await call(manager, '/api/master-data/references/' + domain, {
      record: { code, name, description: 'Referensi sintetis untuk pengujian integrasi', status: 'active' }
    }, 201)).record;
    const grade = await call(manager, '/api/master-data/references/academic_grade_level', { record: {
      code: 'UAT-GRADE', name: 'VII', description: 'Jenjang pendidikan untuk pengujian', nisGradeCode: '07', status: 'active' } }, 201);
    const building = await call(manager, '/api/master-data/structures/Gedung', { record: { name: 'Gedung Uji', status: 'Active' } }, 201);
    const room = await call(manager, '/api/master-data/structures/Kamar', { record: { name: 'Kamar Uji',
      parentId: building.record.id, capacity: 4, gender: 'L', status: 'Active' } }, 201);
    const classroom = await call(manager, '/api/master-data/structures/Kelas', { record: {
      name: 'Kelas Uji', grade: 'VII', gradeLevelReferenceId: grade.record.id, status: 'Active' } }, 201);
    const student = await call(manager, '/api/master-data/students', { record: { id: 'UAT-' + randomUUID(),
      name: 'Santri Uji Integrasi', gender: 'L', grade: 'VII', classId: classroom.record.id,
      roomId: room.record.id, buildingId: building.record.id, status: 'Active' } }, 201);
    const studentId = student.record.supabaseId;
    const learner = await createActor(tenant, 'santri', { id: studentId, nis: student.record.nis, name: 'Santri Uji Integrasi' });
    const catalog = (actor, action, item, status = 201) => call(actor, '/api/lms/catalog/' + action, { item }, status);
    const category = await catalog(manager, 'category', { name: 'Kategori Uji', description: 'Materi pembelajaran pengujian LMS' });
    const courseInput = { clientRequestId: randomUUID(), categoryId: category.id, gradeLevelReferenceId: grade.record.id,
      title: 'Kursus Uji', description: 'Kursus sintetis', status: 'published' };
    const course = await catalog(teacher, 'course', courseInput);
    const replay = await catalog(teacher, 'course', courseInput, 200);
    assert.equal(replay.id, course.id);
    await catalog(teacher, 'course', { ...courseInput, title: 'Kursus Berbeda' }, 409);
    await catalog(foreign, 'course', { ...courseInput, clientRequestId: randomUUID(), instructorUserId: teacher.uid }, 400);
    const module = await catalog(teacher, 'module', { clientRequestId: randomUUID(), courseId: course.id, title: 'Modul Uji' });
    const material = await catalog(teacher, 'material', { clientRequestId: randomUUID(), courseId: course.id,
      moduleId: module.id, title: 'Materi Uji', type: 'text', body: 'Isi materi sintetis' });
    const assignment = await catalog(teacher, 'assignment', { clientRequestId: randomUUID(), courseId: course.id,
      moduleId: module.id, title: 'Tugas Uji', instructions: 'Jawab pertanyaan uji', status: 'published', maxScore: 100 });
    await catalog(manager, 'enroll', { courseId: course.id, studentId });
    const progress = await call(learner, '/api/lms/progress', { materialId: material.id, positionSeconds: 30, completed: true }, 200);
    assert.ok(progress);
    const submissionInput = { requestId: randomUUID(), responseText: 'Jawaban sintetis', resourceUrl: '' };
    const submission = await call(learner, '/api/lms/assignments/' + assignment.id + '/submissions', submissionInput, 201);
    const repeated = await call(learner, '/api/lms/assignments/' + assignment.id + '/submissions', submissionInput, 201);
    assert.equal(repeated.id, submission.id);
    await call(learner, '/api/lms/assignments/' + assignment.id + '/submissions', { ...submissionInput, responseText: 'Berbeda' }, 409);
    const gradeInput = { requestId: randomUUID(), score: 90, feedback: 'Baik' };
    await call(teacher, '/api/lms/submissions/' + submission.id + '/grade', gradeInput, 200, 'PATCH');
    await call(learner, '/api/lms/submissions/' + submission.id + '/grade', gradeInput, 403, 'PATCH');
    const snapshot = await call(learner, '/api/lms/snapshot', undefined, 200);
    assert.ok(JSON.stringify(snapshot).includes(course.id) && JSON.stringify(snapshot).includes(submission.id));
    const foreignSnapshot = await call(foreign, '/api/lms/snapshot', undefined, 200);
    assert.ok(!JSON.stringify(foreignSnapshot).includes(course.id));
    await call(learner, '/api/healthcare/records', { studentId }, 403);
    const medical = await call(manager, '/api/healthcare/records', { studentId, bloodType: 'O',
      heightCm: 160, weightKg: 50, allergies: 'Tidak ada', chronicConditions: '', lastCheck: '2026-12-15' }, 201);
    assert.ok(medical.id);
    const visitInput = { clientRequestId: randomUUID(), studentId, visitDate: '2026-12-15', visitTime: '09:00',
      complaint: 'Keluhan sintetis', status: 'monitoring', diagnosis: 'Uji', actionTaken: 'Observasi' };
    const visit = await call(manager, '/api/healthcare/visits', visitInput, 201);
    const visitReplay = await call(manager, '/api/healthcare/visits', visitInput, 201);
    assert.equal(visitReplay.id, visit.id);
    await call(manager, '/api/healthcare/visits', { ...visitInput, complaint: 'Berbeda' }, 409);
    await call(foreign, '/api/healthcare/visits', { ...visitInput, clientRequestId: randomUUID() }, 400);
    const medCategory = await ref('healthcare_medicine_category', 'UAT-OBAT', 'Kategori Obat Uji');
    const medUnit = await ref('healthcare_medicine_unit', 'UAT-SAT', 'Tablet Uji');
    const medicine = await call(manager, '/api/healthcare/medicines', { clientRequestId: randomUUID(), name: 'Obat Sintetis',
      categoryReferenceId: medCategory.id, unitReferenceId: medUnit.id, initialStock: 10, minStock: 2 }, 201);
    const adjust = { medicineId: medicine.id, requestId: randomUUID(), delta: -2, reason: 'Uji pemakaian' };
    await call(manager, '/api/healthcare/stock-adjustments', adjust, 201);
    await call(manager, '/api/healthcare/stock-adjustments', adjust, 201);
    const health = await call(manager, '/api/healthcare/snapshot', undefined, 200);
    assert.ok(JSON.stringify(health).includes(visit.id) && JSON.stringify(health).includes(medicine.id));
    const permitInput = { clientRequestId: randomUUID(), studentId, type: 'Keluar Area',
      reason: 'Keperluan sintetis', startDate: '2026-12-16', endDate: '2026-12-16' };
    const permit = await call(learner, '/api/boarding/permits', permitInput, 201);
    const permitReplay = await call(learner, '/api/boarding/permits', permitInput, 200);
    assert.equal(permitReplay.permitId, permit.permitId);
    await call(learner, '/api/boarding/permits/' + permit.permitId + '/status', { clientRequestId: randomUUID(), status: 'Approved' }, 403);
    await call(manager, '/api/boarding/permits/' + permit.permitId + '/status', { clientRequestId: randomUUID(), status: 'Pending Keamanan' }, 200);
    await call(manager, '/api/boarding/permits/' + permit.permitId + '/status', { clientRequestId: randomUUID(), status: 'Approved' }, 200);
    const attendance = await call(manager, '/api/boarding/attendance', { clientRequestId: randomUUID(), studentId,
      attendanceDate: '2026-12-15', status: 'Hadir' }, 200);
    assert.ok(attendance.recordId);
    const attendanceBeforeGate = await call(manager, '/api/boarding/attendance?date=2026-12-15', undefined, 200);
    const studentAttendanceBeforeGate = attendanceBeforeGate.records.find(row => row.studentId === studentId);
    assert.equal(studentAttendanceBeforeGate?.status, 'Hadir');

    const gateDeviceInput = { clientRequestId: randomUUID(), name: 'Gerbang UAT', location: 'Pintu utama UAT', timeZone: 'Asia/Jakarta' };
    const gateDevice = await call(manager, '/api/boarding/gate-devices', gateDeviceInput, 201);
    const gateDeviceReplay = await call(manager, '/api/boarding/gate-devices', gateDeviceInput, 200);
    assert.equal(gateDeviceReplay.deviceId, gateDevice.deviceId);
    assert.equal(gateDeviceReplay.alreadyApplied, true);
    await call(learner, '/api/boarding/gate-devices', undefined, 403);
    const foreignGateDevices = await call(foreign, '/api/boarding/gate-devices', undefined, 200);
    assert.ok(!foreignGateDevices.devices.some(row => row.id === gateDevice.deviceId), 'gate devices stay inside their tenant');
    await call(foreign, '/api/boarding/gate-devices/status', { deviceId: gateDevice.deviceId,
      clientRequestId: randomUUID(), status: 'inactive' }, 404);

    const gateRows = [{ eventId: 'UAT-SCAN-' + randomUUID(), studentCode: student.record.nis,
      direction: 'entry', occurredAt: '2026-12-15T08:15:00+07:00' }];
    const gatePreview = await call(manager, '/api/boarding/gate-events/import', {
      deviceId: gateDevice.deviceId, rows: gateRows, apply: false,
    }, 200);
    assert.equal(gatePreview.canApply, true);
    assert.equal(gatePreview.ready, 1);
    assert.equal(gatePreview.dryRun, true);
    await call(manager, '/api/boarding/gate-events/import', {
      deviceId: gateDevice.deviceId, rows: gateRows, apply: true,
    }, 409);
    const gateImport = await call(manager, '/api/boarding/gate-events/import', {
      deviceId: gateDevice.deviceId, rows: gateRows, expectedFingerprint: gatePreview.fingerprint, apply: true,
    }, 200);
    assert.equal(gateImport.imported, 1);
    assert.equal(gateImport.alreadyApplied, false);
    const gateImportReplay = await call(manager, '/api/boarding/gate-events/import', {
      deviceId: gateDevice.deviceId, rows: gateRows, expectedFingerprint: gatePreview.fingerprint, apply: true,
    }, 200);
    assert.equal(gateImportReplay.alreadyApplied, true);
    const gateEvents = await call(manager, '/api/boarding/gate-events?from=2026-12-15&to=2026-12-15', undefined, 200);
    assert.ok(gateEvents.events.some(row => row.eventId === gateRows[0].eventId
      && row.studentName === student.record.name && row.nis === student.record.nis));
    const foreignGateEvents = await call(foreign, '/api/boarding/gate-events?from=2026-12-15&to=2026-12-15', undefined, 200);
    assert.ok(!foreignGateEvents.events.some(row => row.eventId === gateRows[0].eventId), 'gate events stay inside their tenant');
    const changedGatePreview = await call(manager, '/api/boarding/gate-events/import', {
      deviceId: gateDevice.deviceId, rows: [{ ...gateRows[0], direction: 'exit' }], apply: false,
    }, 200);
    assert.equal(changedGatePreview.canApply, false, 'an existing device event cannot be changed on replay');
    assert.equal(changedGatePreview.issues.length, 1);

    const attendanceAfterGate = await call(manager, '/api/boarding/attendance?date=2026-12-15', undefined, 200);
    const studentAttendanceAfterGate = attendanceAfterGate.records.find(row => row.studentId === studentId);
    assert.equal(studentAttendanceAfterGate?.status, studentAttendanceBeforeGate.status,
      'gate import does not write attendance status');
    assert.equal(studentAttendanceAfterGate?.markedAt, studentAttendanceBeforeGate.markedAt,
      'gate import does not rewrite attendance history');
    const permits = await call(learner, '/api/boarding/permits', undefined, 200);
    assert.ok(JSON.stringify(permits).includes(permit.permitId));
    console.log('LMS, healthcare and boarding relational UAT passed, including gate import and tenant isolation.');
  } catch (error) { failure = error; }
  finally {
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([new Promise(resolve => server.once('exit', resolve)), sleep(3000)]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
    if (tenantIds.length || userIds.length) {
      try { await isolateSyntheticTenantFixture(admin, { tenantIds, userIds }); }
      catch (error) { failure ||= error; }
    }
  }
  if (failure) throw failure;
}
main().catch(error => {
  console.error('Education UAT failed: ' + String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]').slice(0, 240));
  process.exitCode = 1;
});
