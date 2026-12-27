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
      await insert(admin, 'tenants', { id, slug: 'hris-boarding-uat-' + id.slice(0, 12), name: 'UAT SDM dan Asrama', status: 'active' });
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
    const foreign = await createActor(foreignTenant, 'admin');
    const port = await portNumber();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true', SUPABASE_HRIS_RUNTIME_ENABLED: 'true',
        SUPABASE_HRIS_SHIFTS_RUNTIME_ENABLED: 'true', SUPABASE_BOARDING_RUNTIME_ENABLED: 'true',
        SUPABASE_BOARDING_DISCIPLINE_RUNTIME_ENABLED: 'true', SUPABASE_BOARDING_FACILITY_OPS_RUNTIME_ENABLED: 'true' },
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/hris/snapshot');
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
    const unitId = randomUUID();
    await insert(admin, 'organization_units', { id: unitId, tenant_id: tenant, code: 'UAT-HRIS',
      name: 'Unit SDM Uji', unit_type: 'lainnya', status: 'active',
      created_by_user_id: manager.uid, updated_by_user_id: manager.uid });
    const title = await ref('hris_job_title', 'UAT-TITLE', 'Petugas Uji');
    const titleId = title.id;
    const freshFormSnapshot = await call(manager, '/api/hris/snapshot', undefined, 200);
    assert.ok(freshFormSnapshot.jobTitleOptions.some(item => item.id === titleId && item.name === 'Petugas Uji'),
      'A job title created through the application must be available to the employee form.');
    const foreignCatalog = await call(foreign, '/api/hris/snapshot', undefined, 200);
    assert.ok(!foreignCatalog.jobTitleOptions.some(item => item.id === titleId),
      'A job title reference must not appear in another tenant employee form.');
    const employeeInput = { id: randomUUID(), clientRequestId: randomUUID(), fullName: 'Pegawai Uji',
      jobTitleReferenceId: titleId, organizationUnitId: unitId, employmentStatus: 'active' };
    const employee = await call(manager, '/api/hris/employees', { employee: employeeInput }, 200);
    const employeeReplay = await call(manager, '/api/hris/employees', { employee: employeeInput }, 200);
    assert.equal(employeeReplay.id, employee.id, 'Employee replay');
    await call(learner, '/api/hris/employees', { employee: employeeInput }, 403);
    await call(foreign, '/api/hris/employees', { employee: { ...employeeInput, id: randomUUID(),
      clientRequestId: randomUUID(), fullName: 'Pegawai tenant lain' } }, 400);
    const staffAttendance = { employeeId: employee.id, workDate: '2026-12-14', status: 'present',
      checkInAt: '2026-12-14T00:00:00Z', checkOutAt: null, clientRequestId: randomUUID(),
      offlineScope: { tenantId: tenant, actorId: manager.uid } };
    const staffRecord = await call(manager, '/api/hris/attendance', staffAttendance, 200);
    const staffReplay = await call(manager, '/api/hris/attendance', staffAttendance, 200);
    assert.equal(staffReplay.id, staffRecord.id, 'Offline staff attendance replay');
    await call(manager, '/api/hris/attendance', { ...staffAttendance, clientRequestId: randomUUID() }, 409);
    await call(manager, '/api/hris/attendance', { ...staffAttendance, offlineScope: { tenantId: tenant, actorId: learner.uid } }, 403);
    await call(learner, '/api/hris/attendance', staffAttendance, 403);
    const templateInput = { id: randomUUID(), clientRequestId: randomUUID(), name: 'Shift Uji',
      weekdayMask: 127, startsAt: '08:00', endsAt: '16:00', breakMinutes: 60 };
    const template = await call(manager, '/api/hris/shifts/templates', { template: templateInput }, 201);
    const templateReplay = await call(manager, '/api/hris/shifts/templates', { template: templateInput }, 201);
    assert.equal(templateReplay.id, template.id, 'Shift template replay');
    const assignmentInput = { id: randomUUID(), clientRequestId: randomUUID(), employeeId: employee.id,
      shiftTemplateId: template.id, startsOn: '2026-12-15', endsOn: '2026-12-21' };
    const assignment = await call(manager, '/api/hris/shifts/assignments', { assignment: assignmentInput }, 201);
    await call(manager, '/api/hris/shifts/assignments', { assignment: { ...assignmentInput,
      id: randomUUID(), clientRequestId: randomUUID() } }, 409);
    const cancel = { clientRequestId: randomUUID() };
    await call(manager, '/api/hris/shifts/assignments/' + assignment.id + '/cancel', cancel, 200);
    await call(manager, '/api/hris/shifts/assignments/' + assignment.id + '/cancel', cancel, 200);
    await call(manager, '/api/hris/shifts/templates/' + template.id + '/deactivate', { clientRequestId: randomUUID() }, 200);
    const leaveInput = { clientRequestId: randomUUID(), employeeId: employee.id, leaveType: 'annual',
      startsOn: '2026-12-22', endsOn: '2026-12-23', reason: 'Keperluan uji' };
    const leave = await call(manager, '/api/hris/leave-requests', { leaveRequest: leaveInput }, 201);
    const leaveReplay = await call(manager, '/api/hris/leave-requests', { leaveRequest: leaveInput }, 201);
    assert.equal(leaveReplay.id, leave.id, 'Leave replay');
    await call(manager, '/api/hris/leave-requests', { leaveRequest: { ...leaveInput, clientRequestId: randomUUID() } }, 409);
    const review = { clientRequestId: randomUUID(), leaveRequestId: leave.id, status: 'approved', reviewNote: 'Uji' };
    await call(manager, '/api/hris/leave-requests/' + leave.id + '/review', review, 200);
    await call(manager, '/api/hris/leave-requests/' + leave.id + '/review', review, 200);
    const hris = await call(manager, '/api/hris/snapshot', undefined, 200);
    const persistedEmployee = hris.employees.find(item => item.id === employee.id);
    assert.ok(persistedEmployee && hris.leaveRequests.some(item => item.id === leave.id));
    assert.equal(persistedEmployee.jobTitleReferenceId, titleId, 'The employee retains the selected job-title relationship.');
    assert.equal(persistedEmployee.jobTitle, 'Petugas Uji', 'The linked employee name is read back from the job-title catalog.');
    assert.equal(persistedEmployee.organizationUnitId, unitId, 'The employee retains the selected organization-unit relationship.');
    assert.ok(hris.jobTitleOptions.some(item => item.id === titleId), 'The saved job title remains available after employee save.');
    const foreignHris = await call(foreign, '/api/hris/snapshot', undefined, 200);
    assert.ok(!foreignHris.employees.some(item => item.id === employee.id));
    assert.ok(!foreignHris.jobTitleOptions.some(item => item.id === titleId));

    const incidentInput = { clientRequestId: randomUUID(), studentId, offense: 'Catatan uji',
      category: 'Ringan', points: 5, incidentDate: '2026-12-15' };
    const incident = await call(manager, '/api/boarding/discipline', incidentInput, 201);
    const incidentReplay = await call(manager, '/api/boarding/discipline', incidentInput, 200);
    assert.equal(incidentReplay.incidentId, incident.incidentId, 'Discipline replay');
    await call(learner, '/api/boarding/discipline', incidentInput, 403);
    const resolveIncident = { clientRequestId: randomUUID() };
    await call(manager, '/api/boarding/discipline/' + incident.incidentId + '/resolve', resolveIncident, 200);
    await call(manager, '/api/boarding/discipline/' + incident.incidentId + '/resolve', resolveIncident, 200);
    const auditInput = { clientRequestId: randomUUID(), roomId: room.record.id, date: '2026-12-15',
      score: 85, notes: 'Audit sintetis' };
    const audit = await call(manager, '/api/boarding/facility-ops/audits', auditInput, 201);
    const auditReplay = await call(manager, '/api/boarding/facility-ops/audits', auditInput, 200);
    assert.equal(auditReplay.auditId, audit.auditId, 'Audit replay');
    const ticketInput = { clientRequestId: randomUUID(), roomId: room.record.id, issue: 'Lampu Uji',
      description: 'Laporan sintetis', priority: 'Medium' };
    const ticket = await call(learner, '/api/boarding/facility-ops/tickets', ticketInput, 201);
    const ticketReplay = await call(learner, '/api/boarding/facility-ops/tickets', ticketInput, 200);
    assert.equal(ticketReplay.ticketId, ticket.ticketId, 'Ticket replay');
    await call(learner, '/api/boarding/facility-ops/tickets/' + ticket.ticketId + '/resolve', { clientRequestId: randomUUID() }, 403);
    const resolveTicket = { clientRequestId: randomUUID() };
    await call(manager, '/api/boarding/facility-ops/tickets/' + ticket.ticketId + '/resolve', resolveTicket, 200);
    await call(manager, '/api/boarding/facility-ops/tickets/' + ticket.ticketId + '/resolve', resolveTicket, 200);
    const boarding = await call(manager, '/api/boarding/facility-ops', undefined, 200);
    assert.ok(JSON.stringify(boarding).includes(ticket.ticketId) && JSON.stringify(boarding).includes(audit.auditId));
    const foreignBoarding = await call(foreign, '/api/boarding/facility-ops', undefined, 200);
    assert.ok(!JSON.stringify(foreignBoarding).includes(ticket.ticketId));
    console.log('HRIS and boarding workflows UAT passed.');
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
  console.error('HRIS and boarding UAT failed: ' + String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]').slice(0, 240));
  process.exitCode = 1;
});
