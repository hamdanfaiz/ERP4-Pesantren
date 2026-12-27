import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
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
      await insert(admin, 'tenants', { id, slug: 'domain-uat-' + id.slice(0, 12), name: 'UAT domain sintetis', status: 'active' });
      tenantIds.push(id);
      return id;
    }
    async function createActor(tenantId, role) {
      const email = 'domain-uat-' + randomUUID() + '@example.test';
      const password = 'Uat-' + randomUUID() + '-Aa1!';
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error('Auth fixture failed (' + safeCode(created.error) + ').');
      const uid = created.data.user.id;
      userIds.push(uid);
      await insert(admin, 'profiles', { user_id: uid, tenant_id: tenantId, email, display_name: 'UAT ' + role,
        role, status: 'active', module_permissions: {} });
      const auth = createClient(url, anonKey, options);
      const signed = await auth.auth.signInWithPassword({ email, password });
      if (signed.error || !signed.data.session?.access_token) throw new Error('Fixture sign-in failed.');
      return { uid, token: signed.data.session.access_token };
    }
    const tenant = await createTenant();
    const foreignTenant = await createTenant();
    const manager = await createActor(tenant, 'admin');
    const teacher = await createActor(tenant, 'pegawai');
    const foreign = await createActor(foreignTenant, 'admin');
    const port = await portNumber();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true', SUPABASE_HRIS_RUNTIME_ENABLED: 'true',
        SUPABASE_ENTERPRISE_UNITS_RUNTIME_ENABLED: 'false' },
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/master-data/structures');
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
    const gradeInput = { record: { code: 'UAT-GRADE', name: 'VII', description: 'Jenjang pendidikan untuk pengujian', nisGradeCode: '07', status: 'active' } };
    const grade = await call(manager, '/api/master-data/references/academic_grade_level', gradeInput, 201);
    assert.ok(grade.record?.id, 'Grade reference created');
    const building = await call(manager, '/api/master-data/structures/Gedung', { record: { name: 'Gedung Uji', status: 'Active' } }, 201);
    const room = await call(manager, '/api/master-data/structures/Kamar', { record: {
      name: 'Kamar Uji', parentId: building.record.id, capacity: 4, gender: 'L', status: 'Active' } }, 201);
    const classroom = await call(manager, '/api/master-data/structures/Kelas', { record: {
      name: 'Kelas Uji', grade: 'VII', gradeLevelReferenceId: grade.record.id, status: 'Active' } }, 201);
    assert.ok(building.record.id && room.record.id && classroom.record.id, 'Structure identifiers generated');
    const input = { record: { id: 'UAT-' + randomUUID(), name: 'Santri Uji Satu', gender: 'L', grade: 'VII',
      classId: classroom.record.id, roomId: room.record.id, buildingId: building.record.id, status: 'Active' } };
    const first = await call(manager, '/api/master-data/students', input, 201);
    const second = await call(manager, '/api/master-data/students', { record: { ...input.record,
      id: 'UAT-' + randomUUID(), name: 'Santri Uji Dua' } }, 201);
    assert.ok(first.record.nis && second.record.nis && first.record.nis !== second.record.nis, 'Unique generated NIS');
    const detail = await call(manager, '/api/master-data/students/' + first.record.supabaseId, undefined, 200);
    assert.equal(detail.record?.nis, first.record.nis, 'Student readback');
    await call(foreign, '/api/master-data/students/' + first.record.supabaseId, undefined, 404);
    const importId = 'UAT-IMPORT-' + randomUUID();
    const importRows = [{ id: importId, name: 'Santri Impor Uji', nis: String(randomInt(800000000, 999999999)),
      gender: 'L', grade: 'VII', className: 'Kelas Uji', room: 'Kamar Uji', dormitory: 'Gedung Uji', status: 'Aktif' }];
    const duplicateImportRows = [importRows[0], { ...importRows[0], name: 'Duplikat Baris Uji' }];
    const duplicatePreview = await call(manager, '/api/master-data/students/import/preview', { rows: duplicateImportRows }, 200);
    assert.equal(duplicatePreview.readyCount, 1, 'One valid row remains visible in a duplicate preview');
    assert.equal(duplicatePreview.errorCount, 1, 'Duplicate source IDs are identified before import');
    await call(manager, '/api/master-data/students/import/apply', { rows: duplicateImportRows }, 400);
    const rejectedImport = await admin.from('students').select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenant).eq('source_system', 'legacy_import').eq('source_record_id', importId);
    assert.equal(rejectedImport.error, null);
    assert.equal(rejectedImport.count, 0, 'An invalid duplicate batch must not partially import its valid row');
    await call(teacher, '/api/master-data/students/import/preview', { rows: importRows }, 403);
    await call(teacher, '/api/master-data/students/import/apply', { rows: importRows }, 403);
    const unauthorizedImport = await admin.from('students').select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenant).eq('source_system', 'legacy_import').eq('source_record_id', importId);
    assert.equal(unauthorizedImport.error, null);
    assert.equal(unauthorizedImport.count, 0, 'An unauthorized import attempt must not write student data');
    const importPreview = await call(manager, '/api/master-data/students/import/preview', { rows: importRows }, 200);
    assert.equal(importPreview.readyCount, 1, 'Valid template row passes relational preflight');
    assert.equal(importPreview.errorCount, 0, 'Valid template row has no relation errors');
    const importResult = await call(manager, '/api/master-data/students/import/apply', { rows: importRows }, 200);
    assert.equal(importResult.imported, 1, 'Valid template row is imported');
    assert.equal(importResult.errorCount, 0, 'Valid template import has no backend errors');
    const importedRow = await admin.from('students')
      .select('id,tenant_id,source_system,source_record_id,nis,grade,grade_level_reference_id,class_id,room_id,building_id')
      .eq('tenant_id', tenant).eq('source_system', 'legacy_import').eq('source_record_id', importId).single();
    assert.equal(importedRow.error, null, 'Imported student is present in the owning tenant');
    assert.equal(importedRow.data.nis, importRows[0].nis, 'Imported unique NIS is preserved');
    assert.equal(importedRow.data.grade_level_reference_id, grade.record.id, 'Imported grade is linked to the tenant catalog');
    assert.equal(importedRow.data.class_id, classroom.record.id, 'Imported class relation is preserved');
    assert.equal(importedRow.data.room_id, room.record.id, 'Imported room assignment is persisted');
    assert.equal(importedRow.data.building_id, building.record.id, 'Imported building relation is derived and persisted');
    const importedDetail = await call(manager, '/api/master-data/students/' + importedRow.data.id, undefined, 200);
    assert.equal(importedDetail.record?.name, importRows[0].name, 'Imported student is readable through Master Data API');
    assert.equal(importedDetail.record?.classId, classroom.record.id, 'Master Data API returns the imported class relation');
    const repeatedPreview = await call(manager, '/api/master-data/students/import/preview', { rows: importRows }, 200);
    assert.equal(repeatedPreview.skippedCount, 1, 'Previously imported source row is identified as a skip');
    const repeatedImport = await call(manager, '/api/master-data/students/import/apply', { rows: importRows }, 200);
    assert.equal(repeatedImport.imported, 0, 'Retry does not create a second student');
    assert.equal(repeatedImport.skipped, 1, 'Retry reports the already imported row');
    const exportResult = await call(manager, '/api/master-data/students/export', undefined, 200);
    assert.ok(exportResult.records.some(record => record.id === importedRow.data.id && record.nis === importRows[0].nis),
      'Imported linked student is available in the tenant export');
    const foreignExport = await call(foreign, '/api/master-data/students/export', undefined, 200);
    assert.ok(!foreignExport.records.some(record => record.id === importedRow.data.id), 'Student export is tenant-scoped');
    const structures = await call(manager, '/api/master-data/structures', undefined, 200);
    assert.ok(JSON.stringify(structures).includes(room.record.id), 'Structure readback');
    const naming = await call(manager, '/api/master-data/naming-series', undefined, 200);
    const nis = naming.records.find(row => row.seriesKey === 'nis');
    assert.ok(nis, 'NIS series available');
    const savedSeries = await call(manager, '/api/master-data/naming-series/nis', {
      seriesKey: 'nis', formatTemplate: nis.formatTemplate, sequenceWidth: nis.sequenceWidth,
      resetPeriod: nis.resetPeriod, startNumber: nis.startNumber, isActive: nis.isActive,
      clientRequestId: randomUUID(),
    }, 200, 'PUT');
    assert.equal(savedSeries.record.seriesKey, 'nis', 'NIS series saved');
    await call(teacher, '/api/hris/snapshot', undefined, 403);
    const overrides = { 'hris.tab.attendance': true, 'hris.field.attendance-records': true };
    await call(manager, '/api/users/' + teacher.uid, { modulePermissions: { hris: true }, rolePermissionOverrides: overrides }, 200, 'PATCH');
    const hris = await call(teacher, '/api/hris/snapshot', undefined, 200);
    assert.ok(Array.isArray(hris.attendance) && hris.employees.length === 0, 'Employee limited view');
    await call(teacher, '/api/hris/attendance', {}, 403);
    await call(foreign, '/api/users/' + teacher.uid, { status: 'disabled' }, 403, 'PATCH');
    await call(manager, '/api/users/' + teacher.uid, { modulePermissions: { hris: false }, rolePermissionOverrides: {} }, 200, 'PATCH');
    await call(teacher, '/api/hris/snapshot', undefined, 403);
    console.log('Master data, naming series and user permission UAT passed with isolated synthetic tenants.');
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
  console.error('Domain UAT failed: ' + String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]').slice(0, 240));
  process.exitCode = 1;
});
