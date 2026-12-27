import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const safeCode = error => String(error?.code || error?.name || 'unknown').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);

async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}

async function main() {
  const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment();
  assertSyntheticUatTarget(target, url);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, options);
  const tenantIds = [], userIds = [];
  let server, failure, candidateId = '', storedDocumentPaths = [];

  try {
    const tenantId = randomUUID();
    tenantIds.push(tenantId);
    const tenantResult = await admin.from('tenants').insert({ id: tenantId,
      slug: 'ppdb-uat-' + tenantId.slice(0, 12), name: 'UAT PPDB Sintetis', status: 'active' });
    assert.ok(!tenantResult.error, 'Synthetic PPDB tenant creation failed.');

    const foreignTenantId = randomUUID();
    tenantIds.push(foreignTenantId);
    const foreignTenantResult = await admin.from('tenants').insert({ id: foreignTenantId,
      slug: 'ppdb-uat-foreign-' + foreignTenantId.slice(0, 8), name: 'UAT PPDB Tenant Lain', status: 'active' });
    assert.ok(!foreignTenantResult.error, 'Synthetic foreign tenant creation failed.');

    async function createAdminActor(actorTenantId, label, permissions = {}) {
      const email = 'ppdb-' + randomUUID() + '@example.test';
      const password = 'Uat-' + randomUUID() + '-Aa1!';
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      assert.ok(!created.error && created.data.user, 'Synthetic PPDB Auth account creation failed.');
      const uid = created.data.user.id;
      userIds.push(uid);
      const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: actorTenantId, email,
        display_name: label, role: 'admin', status: 'active', module_permissions: permissions });
      assert.ok(!profile.error, 'Synthetic PPDB profile creation failed.');
      const client = createClient(url, anonKey, options);
      const signed = await client.auth.signInWithPassword({ email, password });
      assert.ok(!signed.error && signed.data.session?.access_token, 'Synthetic PPDB sign-in failed.');
      return { uid, token: signed.data.session.access_token };
    }

    const manager = await createAdminActor(tenantId, 'Admin PPDB UAT');
    const reviewer = await createAdminActor(tenantId, 'Pemeriksa PPDB UAT');
    const restrictedManager = await createAdminActor(tenantId, 'Admin PPDB Terbatas UAT', { ppdb: false });
    const foreignManager = await createAdminActor(foreignTenantId, 'Admin Tenant Lain UAT');
    const gradeCode = '07';
    const grade = await admin.from('tenant_reference_items').insert({ tenant_id: tenantId, domain: 'academic_grade_level',
      code: 'UAT-' + randomUUID().slice(0, 12), name: 'VII', nis_grade_code: gradeCode,
      description: 'Jenjang sintetis untuk UAT PPDB', status: 'active', created_by_user_id: manager.uid,
      updated_by_user_id: manager.uid }).select('id,name').single();
    assert.ok(!grade.error && grade.data?.id, 'Synthetic PPDB grade reference creation failed.');
    const settings = await admin.from('tenant_settings').insert({ tenant_id: tenantId, settings: {
      generalSettings: { academicYear: '2026/2027', timezone: 'Asia/Jakarta' },
      orgInfo: { schoolName: 'Pesantren UAT Sintetis', address: 'Alamat sintetis', phone: '0210000000' },
    } });
    assert.ok(!settings.error, 'Synthetic PPDB tenant settings creation failed.');

    const port = await availablePort();
    const origin = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_PUBLIC_PPDB_RUNTIME_ENABLED: 'true', PUBLIC_PPDB_ENABLED: 'true', PUBLIC_PPDB_TENANT_ID: tenantId,
        SUPABASE_PPDB_RUNTIME_ENABLED: 'true', SUPABASE_PPDB_DOCUMENTS_RUNTIME_ENABLED: 'true',
        SUPABASE_PPDB_ONBOARDING_RUNTIME_ENABLED: 'true', SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true',
        SUPABASE_BOARDING_RUNTIME_ENABLED: 'true',
        PII_ENCRYPTION_KEY: randomBytes(32).toString('hex'), PII_FINGERPRINT_KEY: randomBytes(32).toString('hex'),
      },
      stdio: ['ignore', 'ignore', 'ignore'],
    });

    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/public/ppdb/config', { redirect: 'error' });
        ready = response.status === 200;
        await response.body?.cancel();
        if (ready) break;
      } catch { /* The local server is still starting. */ }
      await delay(250);
    }
    assert.ok(ready, 'Local PPDB UAT API did not become ready.');

    async function call(actor, path, body, expectedStatus, method) {
      const response = await fetch(origin + path, { method: method || (body === undefined ? 'GET' : 'POST'),
        redirect: 'error', headers: { Authorization: 'Bearer ' + actor.token,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const payload = await response.json().catch(() => ({}));
      assert.equal(response.status, expectedStatus, `${path.split('?')[0]} expected ${expectedStatus} (${String(payload.code || payload.error || '').replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 100)}).`);
      return payload;
    }

    const configResponse = await fetch(origin + '/api/public/ppdb/config', { redirect: 'error' });
    const publicConfig = await configResponse.json();
    assert.equal(configResponse.status, 200);
    assert.equal(publicConfig.academicYear, '2026/2027');
    assert.deepEqual(publicConfig.gradeLevels, [{ id: grade.data.id, name: 'VII' }], 'Public form exposes only the tenant grade catalog.');

    const numericIdentity = limit => String(BigInt('0x' + randomBytes(8).toString('hex')) % (10n ** BigInt(limit))).padStart(limit, '0');
    const nik = numericIdentity(16), nisn = numericIdentity(10);
    const requestId = randomUUID();
    candidateId = requestId;
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n', 'ascii');
    const pdf = { name: 'berkas-uat.pdf', mimeType: 'application/pdf', base64: pdfBytes.toString('base64') };
    const registrationInput = { clientRequestId: requestId, candidate: {
      name: 'Santri PPDB UAT ' + requestId.slice(0, 8), gender: 'L', grade: 'VII', gradeLevelReferenceId: grade.data.id,
      previousSchool: 'Sekolah Sintetis', nik, nisn, phone: '081234567890', whatsappPhone: '081234567890',
      email: 'wali-' + requestId + '@example.invalid', pob: 'Kota Uji', dob: '2011-03-01',
      address: 'Alamat sintetis', province: 'Provinsi Uji', regency: 'Kabupaten Uji', district: 'Kecamatan Uji', village: 'Kelurahan Uji',
      fatherName: 'Ayah Sintetis', motherName: 'Ibu Sintetis', fatherJob: 'Pekerjaan Uji', motherJob: 'Pekerjaan Uji',
      fatherEducation: 'SMA', motherEducation: 'SMA', familyIncome: 'Data sintetis',
    }, files: { kk: pdf, birthCertificate: pdf, reportCards: pdf, pasPhoto: pdf } };

    const submit = async payload => {
      const response = await fetch(origin + '/api/public/ppdb/registrations', { method: 'POST', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      assert.equal(response.status, 201, `Public PPDB submission expected 201 (${String(data.error || '').replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 100)}).`);
      return data.candidate;
    };

    const submitted = await submit(registrationInput);
    assert.equal(submitted?.id, candidateId);
    assert.ok(candidateId && submitted.registrationId.startsWith('PPDB-2026-'), 'Public registration returns one tenant/year series number.');
    assert.equal(submitted.stage, 'Registered');
    assert.equal(submitted.syncToMasterData, false, 'Public registration does not create a student before Admin onboarding.');
    assert.deepEqual(submitted.documents, { kk: true, birthCertificate: true, reportCards: true, ijazah: false, skhun: false, pasPhoto: true });

    const initialDocumentRows = await admin.from('candidate_documents').select('kk_path,birth_certificate_path,report_cards_path,pas_photo_path')
      .eq('tenant_id', tenantId).eq('candidate_id', candidateId);
    assert.ok(!initialDocumentRows.error && initialDocumentRows.data?.length === 1, 'Initial private document metadata is persisted exactly once.');
    const initialDocumentPaths = Object.values(initialDocumentRows.data[0]).filter(value => typeof value === 'string');
    assert.equal(initialDocumentPaths.length, 4);
    storedDocumentPaths = [...initialDocumentPaths];

    const replay = await submit(registrationInput);
    assert.equal(replay.id, candidateId, 'Same public request is idempotent.');
    assert.equal(replay.registrationId, submitted.registrationId, 'Retry preserves the assigned registration number.');

    const candidateRows = await admin.from('candidates').select('id,name,grade,nik_ciphertext,nik_fingerprint')
      .eq('tenant_id', tenantId).eq('id', candidateId);
    assert.ok(!candidateRows.error && candidateRows.data?.length === 1, 'One persisted candidate is linked to the tenant.');
    assert.ok(candidateRows.data[0].nik_ciphertext && candidateRows.data[0].nik_fingerprint, 'Identity is stored as encrypted material and keyed fingerprint.');
    assert.equal(Object.hasOwn(candidateRows.data[0], 'nik'), false, 'Raw NIK is not persisted as a candidate column.');
    const documentRows = await admin.from('candidate_documents').select('kk_path,birth_certificate_path,report_cards_path,pas_photo_path')
      .eq('tenant_id', tenantId).eq('candidate_id', candidateId);
    assert.ok(!documentRows.error && documentRows.data?.length === 1, 'Document metadata is persisted exactly once.');
    const currentDocumentPaths = Object.values(documentRows.data[0]).filter(value => typeof value === 'string');
    storedDocumentPaths = [...new Set([...storedDocumentPaths, ...currentDocumentPaths])];
    assert.equal(currentDocumentPaths.length, 4);
    assert.ok(currentDocumentPaths.every(path => path.startsWith(`${tenantId}/${candidateId}/`)), 'Private objects stay under their tenant and candidate prefix.');
    assert.ok(currentDocumentPaths.every(path => !initialDocumentPaths.includes(path)), 'A retry replaces document pointers with its newly uploaded objects.');
    for (const previousPath of initialDocumentPaths) {
      const staleObject = await admin.storage.from('ppdb-documents').download(previousPath);
      assert.ok(staleObject.error, 'A successful idempotent retry removes the previous private document object.');
    }

    const [anonymousDocument, adminDocument, adminSearch, restrictedSearch, restrictedDocument, foreignSearch, foreignDocument] = await Promise.all([
      fetch(`${url}/storage/v1/object/ppdb-documents/${storedDocumentPaths[0].split('/').map(encodeURIComponent).join('/')}`, {
        headers: { apikey: anonKey }, redirect: 'error' }),
      fetch(origin + `/api/ppdb/candidates/${candidateId}/documents/kk`, { headers: { Authorization: 'Bearer ' + manager.token }, redirect: 'error' }),
      call(manager, '/api/ppdb/candidates/search', { search: submitted.name }, 200),
      call(restrictedManager, '/api/ppdb/candidates/search', { search: submitted.name }, 403),
      fetch(origin + `/api/ppdb/candidates/${candidateId}/documents/kk`, { headers: { Authorization: 'Bearer ' + restrictedManager.token }, redirect: 'error' }),
      call(foreignManager, '/api/ppdb/candidates/search', { search: submitted.name }, 200),
      fetch(origin + `/api/ppdb/candidates/${candidateId}/documents/kk`, { headers: { Authorization: 'Bearer ' + foreignManager.token }, redirect: 'error' }),
    ]);
    assert.equal(anonymousDocument.ok, false, 'Anonymous storage clients cannot read a private PPDB document.');
    assert.equal(adminDocument.status, 200, 'Authorized tenant Admin can download the document through the audited API.');
    assert.deepEqual(Buffer.from(await adminDocument.arrayBuffer()), pdfBytes, 'Admin download returns the original uploaded bytes.');
    const accessAudit = await admin.from('ppdb_document_access_events').select('actor_user_id,document_key,candidate_id')
      .eq('tenant_id', tenantId).eq('candidate_id', candidateId).eq('actor_user_id', manager.uid).eq('document_key', 'kk');
    assert.ok(!accessAudit.error && accessAudit.data?.length === 1, 'Authorized document download records one tenant-scoped audit event.');
    assert.ok(adminSearch.candidates?.some(row => row.id === candidateId), 'Admin can find the submitted candidate.');
    assert.equal(restrictedDocument.status, 403, 'Account without PPDB module access cannot download candidate documents.');
    assert.ok(!foreignSearch.candidates?.some(row => row.id === candidateId), 'Candidate search is isolated to the Admin tenant.');
    assert.equal(foreignDocument.status, 404, 'Other tenant Admin cannot download candidate documents.');
    await anonymousDocument.body?.cancel();
    await restrictedDocument.body?.cancel();
    await foreignDocument.body?.cancel();

    await call(manager, `/api/ppdb/candidates/${candidateId}`, { core: { stage: 'Entry Exam' } }, 200, 'PATCH');
    await call(manager, `/api/ppdb/candidates/${candidateId}`, {
      core: { stage: 'Interview' }, workflow: {
        examScores: { math: 80, science: 80, english: 80, tpa: 80, quran: 80 },
        interviewScores: { academicPotential: 4, personality: 4, communication: 4 },
      },
    }, 200, 'PATCH');
    const selectionTrack = await call(manager, '/api/ppdb/selection-tracks', {
      action: 'save', gradeId: grade.data.id, name: 'Jalur UAT ' + requestId.slice(0, 8), quota: 1, active: true,
    }, 200);
    assert.ok(selectionTrack.id, 'Selection track is created through the Admin API.');
    await call(manager, '/api/ppdb/selection-tracks', {
      action: 'assign', candidateId, trackId: selectionTrack.id, expectedTrackId: null,
    }, 200);
    await call(manager, `/api/ppdb/candidates/${candidateId}`, { core: { stage: 'Accepted' } }, 409, 'PATCH');
    const selection = await call(manager, '/api/ppdb/selection-preview', {
      gradeId: grade.data.id, trackId: selectionTrack.id, weights: { exam: 60, interview: 40, religious: 0 }, quota: 1,
    }, 200);
    const selectionRow = selection.rows?.find(row => row.id === candidateId);
    assert.ok(selectionRow && selectionRow.rank === 1 && selectionRow.score !== null, 'Interview candidate appears in the ranked selection preview.');
    const decision = await call(manager, '/api/ppdb/selection-decisions', {
      action: 'request', requestId: randomUUID(), candidateId, gradeId: grade.data.id, trackId: selectionTrack.id,
      trackRevision: selection.trackRevision, weights: { exam: 60, interview: 40, religious: 0 }, quota: 1,
      rank: selectionRow.rank, evidenceHash: selectionRow.evidenceHash, outcome: 'accepted', reason: 'UAT keputusan seleksi sintetis',
    }, 200);
    assert.ok(decision.id, 'Admin can request an auditable selection decision.');
    await call(reviewer, '/api/ppdb/selection-decisions', {
      action: 'approve', id: decision.id, reason: 'Persetujuan pemeriksa kedua untuk UAT',
    }, 200);
    const accepted = await call(manager, '/api/ppdb/candidates/search', { search: submitted.name }, 200);
    assert.equal(accepted.candidates?.find(row => row.id === candidateId)?.stage, 'Accepted',
      'Candidate acceptance follows a second-Admin-approved selection decision.');
    const building = await call(manager, '/api/master-data/structures/Gedung', {
      record: { name: 'Gedung PPDB UAT', status: 'Active' },
    }, 201);
    const room = await call(manager, '/api/master-data/structures/Kamar', { record: {
      name: 'Kamar PPDB UAT', parentId: building.record.id, capacity: 1, gender: 'L', status: 'Active',
    } }, 201);
    const classroom = await call(manager, '/api/master-data/structures/Kelas', { record: {
      name: 'Kelas PPDB UAT', grade: 'VII', gradeLevelReferenceId: grade.data.id, status: 'Active',
    } }, 201);
    const onboardingRequestId = randomUUID();
    const assignment = { nis: '', classId: classroom.record.id, roomId: room.record.id,
      buildingId: building.record.id, waliName: 'Wali Sintetis', waliPhone: '081234567891' };
    const onboarded = await call(manager, `/api/ppdb/candidates/${candidateId}/onboard`, {
      clientRequestId: onboardingRequestId, assignment,
    }, 201);
    assert.equal(onboarded.success, true);
    assert.match(onboarded.nis, /^\d{4}07\d{4}$/, 'Onboarding allocates NIS from the configured grade code and naming series.');
    assert.ok(onboarded.santriId && onboarded.waliId, 'Onboarding returns linked student and guardian IDs.');
    const onboardReplay = await call(manager, `/api/ppdb/candidates/${candidateId}/onboard`, {
      clientRequestId: onboardingRequestId, assignment,
    }, 200);
    assert.equal(onboardReplay.nis, onboarded.nis, 'Onboarding retry preserves the same NIS.');
    assert.equal(onboardReplay.santriId, onboarded.santriId, 'Onboarding retry preserves the same student.');
    const student = await call(manager, '/api/master-data/students/' + onboarded.santriId, undefined, 200);
    assert.equal(student.record?.nis, onboarded.nis);
    assert.equal(student.record?.classId, classroom.record.id);
    assert.equal(student.record?.roomId, room.record.id);
    await call(foreignManager, '/api/master-data/students/' + onboarded.santriId, undefined, 404);

    console.log('Public PPDB, private document access, tenant isolation, approved selection decision, onboarding, and automatic NIS UAT passed.');
  } catch (error) {
    failure = error;
  } finally {
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([new Promise(resolve => server.once('exit', resolve)), delay(3000)]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
    if (candidateId && tenantIds.length) {
      try {
        const rows = await admin.from('candidate_documents').select('kk_path,birth_certificate_path,report_cards_path,ijazah_path,skhun_path,pas_photo_path')
          .eq('tenant_id', tenantIds[0]).eq('candidate_id', candidateId);
        if (rows.error) throw rows.error;
        const paths = [...new Set([...(storedDocumentPaths || []), ...Object.values(rows.data?.[0] || {})]
          .filter(value => typeof value === 'string' && value.startsWith(`${tenantIds[0]}/${candidateId}/`)))];
        if (paths.length) {
          const removed = await admin.storage.from('ppdb-documents').remove(paths);
          if (removed.error) throw removed.error;
        }
      } catch (error) { failure ||= new Error(`Synthetic PPDB document cleanup failed (${safeCode(error)}).`); }
    }
    if (tenantIds.length || userIds.length) {
      try { await isolateSyntheticTenantFixture(admin, { tenantIds, userIds }); }
      catch (error) { failure ||= new Error(`Synthetic PPDB fixture isolation failed (${safeCode(error)}).`); }
    }
  }
  if (failure) throw failure;
}

main().catch(error => {
  console.error('PPDB UAT failed: ' + String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]').slice(0, 240));
  process.exitCode = 1;
});
