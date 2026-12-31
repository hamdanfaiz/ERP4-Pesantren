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
    const teacher = await createActor(tenant, 'ustadz');
    const wali = await createActor(tenant, 'wali_santri');
    const foreign = await createActor(foreignTenant, 'admin');
    const gradeId = randomUUID(), classId = 'KLS-' + randomUUID().slice(0, 12);
    const candidateId = randomUUID(), studentId = randomUUID();
    const subjectId = randomUUID(), curriculumId = randomUUID(), assessmentId = randomUUID(), foreignSubject = randomUUID();
    await insert(admin, 'tenant_reference_items', [
      ...[
        [gradeId, 'academic_grade_level', 'UAT-GRADE', 'VII'],
        [subjectId, 'academic_subject', 'UAT-SUBJECT', 'Fiqih Uji'],
        [curriculumId, 'academic_curriculum', 'UAT-CURRICULUM', 'Kurikulum Uji'],
        [assessmentId, 'academic_assessment_type', 'UAT-ASSESSMENT', 'Ulangan Uji'],
      ].map(([id, domain, code, name]) => ({ id, tenant_id: tenant, domain, code, name, description: 'Referensi pengujian domain sintetis', status: 'active',
        ...(id === gradeId ? { nis_grade_code: '07' } : {}), created_by_user_id: manager.uid, updated_by_user_id: manager.uid })),
      { id: foreignSubject, tenant_id: foreignTenant, domain: 'academic_subject', code: 'FOREIGN', name: 'Referensi asing', description: 'Referensi tenant pembanding sintetis',
        status: 'active', created_by_user_id: foreign.uid, updated_by_user_id: foreign.uid },
    ]);
    await insert(admin, 'master_data_records', { tenant_id: tenant, category: 'Kelas', id: classId,
      name: 'Kelas Uji', grade: 'VII', grade_level_reference_id: gradeId, occupied: 0, status: 'Active' });
    const opaque = length => String.fromCharCode(92) + 'x' + randomBytes(length).toString('hex');
    await insert(admin, 'candidates', { id: candidateId, tenant_id: tenant, registration_id: 'UAT-' + randomUUID(),
      name: 'Calon Santri Uji', grade: 'VII', grade_level_reference_id: gradeId,
      nik_ciphertext: opaque(44), nik_fingerprint: opaque(32) });
    await insert(admin, 'students', { id: studentId, tenant_id: tenant, source_candidate_id: candidateId,
      nis: String(randomInt(9000000000, 10000000000)), name: 'Santri Uji Domain', gender: 'L', grade: 'VII',
      grade_level_reference_id: gradeId, nik_ciphertext: opaque(44), nik_fingerprint: opaque(32),
      class_id: classId, status: 'Active' });
    const guardianId = randomUUID();
    await insert(admin, 'guardians', { id: guardianId, tenant_id: tenant, source_candidate_id: candidateId, name: 'Wali Uji', phone: '080000000000', status: 'active' });
    await insert(admin, 'guardian_students', { tenant_id: tenant, guardian_id: guardianId, student_id: studentId, relationship: 'Wali' });
    await insert(admin, 'guardian_user_accounts', { tenant_id: tenant, guardian_id: guardianId, user_id: wali.uid, status: 'active' });
    const santri = await createActor(tenant, 'santri');
    const linked = await admin.from('profiles').update({ linked_santri_id: studentId }).eq('user_id', santri.uid).eq('tenant_id', tenant);
    if (linked.error) throw new Error('Student fixture link failed (' + safeCode(linked.error) + ').');

    const port = await portNumber();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_ACADEMIC_RUNTIME_ENABLED: 'true', SUPABASE_ENTERPRISE_UNITS_RUNTIME_ENABLED: 'false',
        SUPABASE_ALUMNI_RUNTIME_ENABLED: 'true', SUPABASE_ALUMNI_EVENTS_RUNTIME_ENABLED: 'true',
        SUPABASE_ALUMNI_TRACER_RUNTIME_ENABLED: 'true', SUPABASE_COMMUNICATION_RUNTIME_ENABLED: 'true' },
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/academic/snapshot');
        ready = response.status === 401;
        await response.body?.cancel();
        if (ready) break;
      } catch {}
      await sleep(250);
    }
    if (!ready) throw new Error('Local UAT API did not start.');
    async function call(actor, path, body, status) {
      const response = await fetch(origin + path, { method: body === undefined ? 'GET' : 'POST',
        headers: { Authorization: 'Bearer ' + actor.token, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error' });
      const data = await response.json().catch(() => ({}));
      if (response.status !== status) throw new Error(path.split('?')[0] + ' expected ' + status + ' got ' + response.status
        + ' (' + String(data.code || data.error || '').replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 90) + ').');
      return data;
    }
    const requestId = randomUUID();
    const schedule = { record: { clientRequestId: requestId, day: 'Senin', time: '08:00 - 09:00',
      teacherUserId: teacher.uid, classReferenceId: classId, subjectReferenceId: subjectId,
      curriculumReferenceId: curriculumId } };
    const created = await call(manager, '/api/academic/schedule', schedule, 201);
    const replay = await call(manager, '/api/academic/schedule', schedule, 200);
    assert.equal(replay.id, created.id, 'Schedule replay');
    await call(manager, '/api/academic/schedule', { record: { ...schedule.record, clientRequestId: randomUUID(),
      subjectReferenceId: foreignSubject } }, 400);
    await call(teacher, '/api/academic/schedule', schedule, 403);
    const journal = await call(manager, '/api/academic/journal', { record: { clientRequestId: randomUUID(),
      date: '2026-11-20', teacherUserId: teacher.uid, classReferenceId: classId, subjectReferenceId: subjectId,
      topic: 'Materi Uji', attendancePresent: 1, attendanceAbsent: 0, attendanceExcused: 0 } }, 201);
    const assessment = await call(manager, '/api/academic/assessment', { record: { clientRequestId: randomUUID(),
      studentId, teacherUserId: teacher.uid, subjectReferenceId: subjectId, assessmentTypeReferenceId: assessmentId,
      category: 'Formative', score: 85 } }, 201);
    const threshold = await admin.rpc('academic_kktp_threshold', { p_tenant_id: tenant });
    if (threshold.error) throw new Error('Academic threshold fixture failed (' + safeCode(threshold.error) + ').');
    const offlineScope = { tenantId: tenant, actorId: manager.uid };
    const offline = { offlineScope, record: { clientRequestId: randomUUID(), studentId, teacherUserId: teacher.uid,
      subjectReferenceId: subjectId, assessmentTypeReferenceId: assessmentId, category: 'Summative', score: 90,
      expectedClassName: 'Kelas Uji', expectedUnitId: '', expectedThreshold: Number(threshold.data) } };
    await call(manager, '/api/academic/assessment', { ...offline, offlineScope: { ...offlineScope, actorId: teacher.uid } }, 403);
    await call(manager, '/api/academic/assessment', { ...offline, record: { ...offline.record, expectedClassName: 'Kelas Lama' } }, 409);
    await call(manager, '/api/academic/assessment', { ...offline, record: { ...offline.record, expectedThreshold: Number(threshold.data) === 0 ? 1 : 0 } }, 409);
    const competing = { ...offline, record: { ...offline.record, clientRequestId: randomUUID() } };
    const sendOffline = async body => {
      const response = await fetch(origin + '/api/academic/assessment', { method: 'POST',
        headers: { Authorization: 'Bearer ' + manager.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { status: response.status, data: await response.json() };
    };
    const concurrent = await Promise.all([sendOffline(offline), sendOffline(competing)]);
    assert.deepEqual(concurrent.map(r => r.status).sort(), [201, 409], 'Concurrent offline assessments');
    const winner = concurrent[0].status === 201 ? offline : competing;
    const offlineReplay = await call(manager, '/api/academic/assessment', winner, 200);
    assert.equal(offlineReplay.id, concurrent.find(r => r.status === 201).data.id, 'Offline assessment replay');
    const stored = await admin.from('academic_records').select('id,kind,student_id,teacher_user_id')
      .eq('tenant_id', tenant).in('id', [created.id, journal.id, assessment.id]);
    assert.ok(!stored.error && stored.data?.length === 3 && stored.data.some(row =>
      row.id === assessment.id && row.student_id === studentId && row.teacher_user_id === teacher.uid), 'Academic persisted relations');
    const foreignSnapshot = await call(foreign, '/api/academic/snapshot', undefined, 200);
    assert.ok(!JSON.stringify(foreignSnapshot).includes(created.id), 'Academic tenant isolation');

    const reportAction = (action, payload) => ({ action, payload, clientRequestId: randomUUID() });
    await call(manager, '/api/academic/report-cards', reportAction('save_term', {
      name: 'Semester Uji', startsOn: '2020-01-01', endsOn: '2100-12-31',
    }), 201);
    await call(manager, '/api/academic/report-cards', reportAction('assign_homeroom', {
      classId, teacherUserId: teacher.uid,
    }), 201);
    const classExport = '/api/academic/class-report-export?classId=' + encodeURIComponent(classId);
    const unpublished = await call(manager, classExport, undefined, 200);
    assert.equal(unpublished.students.length, 0, 'Unpublished cards excluded');
    await call(foreign, classExport, undefined, 403);
    await call(manager, '/api/academic/class-report-export?classId=', undefined, 400);
    await call(teacher, '/api/academic/report-cards', reportAction('save_comment', { studentId, comment: 'Catatan uji' }), 201);
    const previewPath = '/api/academic/report-card-preview?studentId=' + encodeURIComponent(studentId);
    const draftPreview = await call(teacher, previewPath, undefined, 200);
    assert.equal(draftPreview.isPublished, false, 'Draft preview is marked unpublished');
    assert.equal(draftPreview.student.comment, 'Catatan uji');
    assert.ok(draftPreview.student.lines.some(line => Number(line.score) === 85), 'Draft preview uses source scores');
    await call(wali, previewPath, undefined, 403);
    await call(foreign, previewPath, undefined, 409);
    await call(teacher, '/api/academic/report-card-preview?studentId=invalid', undefined, 400);
    await call(teacher, '/api/academic/report-cards', reportAction('validate_card', { studentId }), 201);
    const validatedPreview = await call(teacher, previewPath, undefined, 200);
    assert.equal(validatedPreview.isPublished, false, 'Validated preview remains unpublished');
    await call(manager, '/api/academic/report-cards', reportAction('publish_card', { studentId }), 201);
    const publishedPreview = await call(teacher, previewPath, undefined, 200);
    assert.equal(publishedPreview.isPublished, true);
    assert.deepEqual(publishedPreview.student.lines, validatedPreview.student.lines, 'Published preview uses frozen lines');
    const published = await call(teacher, classExport, undefined, 200);
    assert.equal(published.students.length, 1, 'Published homeroom card');
    assert.equal(published.students[0].studentId, studentId);
    assert.ok(published.students[0].lines.length > 0, 'Published assessment lines');
    const portal = await call(wali, '/api/academic/portal?studentId=' + encodeURIComponent(studentId), undefined, 200);
    assert.equal(portal.selectedStudentId, studentId, 'Guardian portal student scope');
    assert.equal(portal.reportCards.length, 1, 'Guardian sees only published report');
    assert.deepEqual(portal.reportCards[0].lines, publishedPreview.student.lines, 'Portal uses published scores');
    assert.equal(portal.reportCards[0].publicationIdentity.studentName, 'Santri Uji Domain', 'Frozen report identity');
    assert.ok(portal.reportCards[0].publicationIdentity.letterhead.name, 'Frozen report letterhead');
    await call(wali, '/api/academic/portal?studentId=' + encodeURIComponent(randomUUID()), undefined, 403);
    const studentPortal = await call(santri, '/api/academic/portal', undefined, 200);
    assert.equal(studentPortal.selectedStudentId, studentId, 'Student portal identity');
    assert.deepEqual(studentPortal.reportCards, portal.reportCards, 'Student receives only own published reports');
    await call(santri, '/api/academic/portal?studentId=' + encodeURIComponent(randomUUID()), undefined, 403);
    await call(wali, '/api/academic/portal?reportCursor=invalid', undefined, 400);
    // Seed older published reports in this isolated synthetic tenant to exercise the portal cursor.
    const original = await admin.from('academic_report_cards').select('*').eq('tenant_id', tenant)
      .eq('student_id', studentId).eq('status', 'published').single();
    if (original.error || !original.data) throw new Error('Published report fixture could not be read.');
    const olderTerms = Array.from({ length: 20 }, (_, index) => ({ id: randomUUID(), tenant_id: tenant,
      name: 'Semester Arsip Uji ' + index, starts_on: '2019-01-01', ends_on: '2019-12-31',
      status: 'closed', created_by: manager.uid, updated_by: manager.uid }));
    await insert(admin, 'academic_terms', olderTerms);
    await insert(admin, 'academic_report_cards', olderTerms.map(term => ({ ...original.data,
      id: randomUUID(), term_id: term.id, published_at: '2020-01-01T00:00:00Z' })));
    const reportFirst = await call(wali, '/api/academic/portal?studentId=' + studentId, undefined, 200);
    assert.equal(reportFirst.reportCards.length, 20, 'First report page is bounded');
    assert.ok(reportFirst.reportHasMore && reportFirst.reportNextCursor, 'Older reports are available');
    const reportLast = await call(wali, '/api/academic/portal?studentId=' + studentId + '&reportCursor=' +
      encodeURIComponent(reportFirst.reportNextCursor), undefined, 200);
    assert.equal(reportLast.reportCards.length, 1, 'Final report page');
    assert.equal(reportLast.reportHasMore, false);
    assert.equal(new Set([...reportFirst.reportCards, ...reportLast.reportCards].map(row => row.id)).size, 21,
      'Published timestamp ties do not duplicate or skip reports');
    await call(santri, '/api/academic/portal?studentId=' + randomUUID() + '&reportCursor=' +
      encodeURIComponent(reportFirst.reportNextCursor), undefined, 403);

    const announcement = await call(manager, '/api/communication/announcements', { title: 'Pengumuman Uji',
      content: 'Isi sintetis', target: 'Semua Wali Santri', isUrgent: false }, 201);
    const waliAnnouncements = await call(wali, '/api/communication/announcements', undefined, 200);
    assert.ok(waliAnnouncements.announcements.some(row => row.id === announcement.announcement.id), 'Targeted announcement');
    const ack = '/api/communication/announcements/' + announcement.announcement.id + '/acknowledge';
    await call(teacher, ack, {}, 403);
    await call(wali, ack, {}, 200);
    assert.equal((await call(wali, ack, {}, 200)).alreadyRead, true, 'Acknowledgement replay');
    const foreignAnnouncements = await call(foreign, '/api/communication/announcements', undefined, 200);
    assert.ok(!foreignAnnouncements.announcements.some(row => row.id === announcement.announcement.id), 'Announcement tenant isolation');
    const graduation = { studentId, clientRequestId: randomUUID(), graduationYear: 2026, graduatedAt: '2026-11-20' };
    const graduate = await call(manager, '/api/alumni/graduations', graduation, 201);
    const graduateReplay = await call(manager, '/api/alumni/graduations', graduation, 200);
    assert.equal(graduateReplay.alumniId, graduate.alumniId, 'Graduation replay');
    await call(teacher, '/api/alumni/graduations', graduation, 403);
    const alumni = await call(manager, '/api/alumni', undefined, 200);
    assert.ok(alumni.alumni.some(row => row.studentId === studentId), 'Graduation readback');
    const tracer = { clientRequestId: randomUUID(), alumniProfileId: graduate.alumniId, surveyYear: 2026,
      activityStatus: 'studying', educationLevel: 'bachelor', employmentSector: 'not_applicable', consentConfirmed: true };
    const response = await call(manager, '/api/alumni/tracer', tracer, 201);
    const responseReplay = await call(manager, '/api/alumni/tracer', tracer, 200);
    assert.equal(responseReplay.responseId, response.responseId, 'Tracer replay');
    const event = await call(manager, '/api/alumni/events', { clientRequestId: randomUUID(), title: 'Reuni Uji',
      eventType: 'reunion', startsAt: '2026-12-10T09:00:00+07:00', location: 'Aula Uji' }, 201);
    await call(manager, '/api/alumni/events/' + event.eventId + '/status', { status: 'completed' }, 200);
    const events = await call(manager, '/api/alumni/events', undefined, 200);
    assert.ok(events.events.some(row => row.id === event.eventId && row.status === 'completed'), 'Alumni event readback');

    const ticket = { clientRequestId: randomUUID(), subject: 'Tiket Uji', category: 'Akademik', description: 'Uji sintetis' };
    const ticketCreated = await call(manager, '/api/communication/tickets', ticket, 201);
    const ticketReplay = await call(manager, '/api/communication/tickets', ticket, 200);
    assert.equal(ticketCreated.id, ticketReplay.id, 'Ticket replay');
    const teacherTicket = await call(teacher, '/api/communication/tickets', { ...ticket,
      clientRequestId: randomUUID(), subject: 'Tiket Ustadz Uji' }, 201);
    const waliTicket = await call(wali, '/api/communication/tickets', { ...ticket,
      clientRequestId: randomUUID(), subject: 'Tiket Wali Uji' }, 201);
    await call(santri, '/api/communication/tickets', { ...ticket, clientRequestId: randomUUID() }, 403);
    await call(santri, '/api/communication/ops', undefined, 403);
    const teacherOps = await call(teacher, '/api/communication/ops', undefined, 200);
    assert.deepEqual(teacherOps.tickets.map(row => row.id), [teacherTicket.id], 'Ustadz sees only own ticket');
    assert.equal(teacherOps.tickets[0].events.length, 1, 'Requester sees the creation event for their own ticket');
    assert.equal(teacherOps.tickets[0].events[0].actorDisplayName, 'UAT ustadz', 'Ticket history shows a tenant-scoped actor name');
    assert.equal(teacherOps.tickets[0].events[0].actorRole, 'Ustadz', 'Ticket history shows a safe role label');
    assert.equal(Object.hasOwn(teacherOps.tickets[0].events[0], 'actor_user_id'), false, 'Raw actor UUID is not returned to the client');
    const waliOps = await call(wali, '/api/communication/ops', undefined, 200);
    assert.deepEqual(waliOps.tickets.map(row => row.id), [waliTicket.id], 'Wali sees only own ticket');
    const ticketScope = { tenantId: tenant, actorId: manager.uid };
    const offlineTicket = { ...ticket, clientRequestId: randomUUID(), offlineScope: ticketScope };
    await call(manager, '/api/communication/tickets', { ...offlineTicket, offlineScope: { ...ticketScope, actorId: teacher.uid } }, 403);
    const offlineCreated = await call(manager, '/api/communication/tickets', offlineTicket, 201);
    const offlineReplayed = await call(manager, '/api/communication/tickets', offlineTicket, 200);
    assert.equal(offlineCreated.id, offlineReplayed.id, 'Offline ticket replay');
    await call(manager, '/api/communication/tickets', { ...offlineTicket, description: 'Uraian berubah' }, 409);
    const transitionRequestId = randomUUID();
    const transitionPath = '/api/communication/tickets/' + ticketCreated.id + '/status';
    const transition = { status: 'in_progress', clientRequestId: transitionRequestId };
    const transitioned = await call(manager, transitionPath, transition, 200);
    assert.equal(transitioned.status, 'in_progress');
    assert.equal(transitioned.alreadyApplied, false, 'First ticket transition is applied');
    const transitionReplay = await call(manager, transitionPath, transition, 200);
    assert.equal(transitionReplay.alreadyApplied, true, 'Ticket transition replay is idempotent');
    await call(manager, transitionPath, { status: 'resolved', clientRequestId: transitionRequestId }, 409);
    await call(teacher, transitionPath, { status: 'resolved', clientRequestId: randomUUID() }, 403);
    await call(wali, transitionPath, { status: 'resolved', clientRequestId: randomUUID() }, 403);
    await call(foreign, transitionPath, { status: 'resolved', clientRequestId: randomUUID() }, 404);
    const ops = await call(manager, '/api/communication/ops', undefined, 200);
    const managedTicket = ops.tickets.find(row => row.id === ticketCreated.id);
    assert.ok(managedTicket && managedTicket.status === 'in_progress', 'Ticket readback');
    assert.equal(Object.hasOwn(managedTicket, 'requestedByUserId'), false, 'Requester UUID is not returned to the client');
    assert.deepEqual(managedTicket.events.map(event => event.eventType), ['created', 'status_changed'], 'Admin reads the full status history for a visible ticket');
    assert.deepEqual(managedTicket.events.map(event => event.toStatus), ['open', 'in_progress'], 'Ticket status history has stable from/to labels');
    assert.equal(managedTicket.events[1].actorDisplayName, 'UAT admin', 'Ticket transition history identifies the operator');
    assert.equal(managedTicket.events[1].actorRole, 'Admin', 'Ticket transition history labels the operator role');
    assert.equal(Object.hasOwn(managedTicket.events[1], 'actor_user_id'), false, 'Raw actor UUID is not returned to the client');
    assert.ok(ops.tickets.some(row => row.id === teacherTicket.id) && ops.tickets.some(row => row.id === waliTicket.id),
      'Admin with roster access sees submitted tickets');
    const transitionAudit = await admin.from('communication_ticket_events')
      .select('actor_user_id,details').eq('tenant_id', tenant).eq('ticket_id', ticketCreated.id).eq('event_type', 'status_changed');
    assert.equal(transitionAudit.error, null, 'Ticket transition audit read');
    assert.equal(transitionAudit.data.length, 1, 'Denied and replayed requests do not duplicate status audit events');
    assert.equal(transitionAudit.data[0].actor_user_id, manager.uid, 'Ticket audit records the authorized operator');
    assert.equal(transitionAudit.data[0].details?.to, 'in_progress', 'Ticket audit records the transition target');

    const privacyPath = '/api/communication/privacy-requests';
    const privacyRequest = { requestKey: randomUUID(),
      caseReference: 'UAT-' + randomUUID().slice(0, 10).toUpperCase(), requestType: 'access' };
    const privacyCreated = await call(manager, privacyPath, privacyRequest, 201);
    const privacyReplay = await call(manager, privacyPath, privacyRequest, 200);
    assert.equal(privacyReplay.id, privacyCreated.id, 'Privacy request replay preserves the request');
    assert.equal(privacyReplay.alreadyApplied, true, 'Privacy request replay is idempotent');
    await call(teacher, privacyPath, undefined, 403);
    await call(wali, privacyPath, undefined, 403);
    await call(santri, privacyPath, undefined, 403);
    await call(teacher, privacyPath, { ...privacyRequest, requestKey: randomUUID() }, 403);
    await call(wali, privacyPath, { ...privacyRequest, requestKey: randomUUID() }, 403);
    await call(santri, privacyPath, { ...privacyRequest, requestKey: randomUUID() }, 403);

    const foreignPrivacy = await call(foreign, privacyPath, { requestKey: randomUUID(),
      caseReference: 'UAT-' + randomUUID().slice(0, 10).toUpperCase(), requestType: 'correction' }, 201);
    const privacyList = await call(manager, privacyPath, undefined, 200);
    const listedPrivacy = privacyList.requests.find(row => row.id === privacyCreated.id);
    assert.ok(listedPrivacy && listedPrivacy.status === 'received', 'Admin reads own tenant privacy request');
    assert.ok(!privacyList.requests.some(row => row.id === foreignPrivacy.id), 'Privacy request list is tenant-scoped');
    const privacyTransitionKey = randomUUID();
    const privacyTransition = { requestKey: privacyTransitionKey, id: privacyCreated.id, status: 'verified' };
    const verifiedPrivacy = await call(manager, privacyPath, privacyTransition, 201);
    assert.equal(verifiedPrivacy.id, privacyCreated.id);
    assert.equal(verifiedPrivacy.alreadyApplied, false, 'First privacy status transition is applied');
    const verifiedReplay = await call(manager, privacyPath, privacyTransition, 200);
    assert.equal(verifiedReplay.alreadyApplied, true, 'Privacy status transition replay is idempotent');
    await call(manager, privacyPath, { ...privacyTransition, status: 'in_review' }, 409);
    await call(manager, privacyPath, { requestKey: randomUUID(), id: foreignPrivacy.id, status: 'verified' }, 404);
    const privacyReadback = await call(manager, privacyPath, undefined, 200);
    const verifiedReadback = privacyReadback.requests.find(row => row.id === privacyCreated.id);
    assert.equal(verifiedReadback?.status, 'verified', 'Privacy status is persisted');
    assert.deepEqual(verifiedReadback?.events.map(row => row.status), ['received', 'verified'],
      'Privacy status history is returned in order');
    assert.ok(verifiedReadback?.events.every(row => row.actorDisplayName === 'UAT admin' && row.actorRole === 'Admin'),
      'Privacy history presents the authorized actor name and role');
    assert.ok(verifiedReadback?.events.every(row => !Object.hasOwn(row, 'actor_user_id')),
      'Privacy API does not expose raw actor UUIDs to the client');
    const privacyAudit = await admin.from('communication_privacy_request_events')
      .select('actor_user_id,status').eq('tenant_id', tenant).eq('request_id', privacyCreated.id).order('created_at').order('id');
    assert.equal(privacyAudit.error, null, 'Privacy request audit read');
    assert.deepEqual(privacyAudit.data.map(row => row.status), ['received', 'verified'],
      'Denied and replayed privacy operations do not duplicate audit events');
    assert.ok(privacyAudit.data.every(row => row.actor_user_id === manager.uid), 'Privacy audit records the authorized operator');
    console.log('Academic, Alumni and Communication UAT passed with isolated synthetic tenants.');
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

