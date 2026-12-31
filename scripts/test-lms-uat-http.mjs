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
  const tenant = await admin.from('tenants').insert({ id, slug: `lms-uat-${suffix}`,
    name: 'UAT LMS Sintetis', status: 'active' });
  if (tenant.error) throw new Error('Synthetic tenant creation failed.');
  tenantIds.push(id);
  const email = `lms-${suffix}@example.test`;
  const password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: id, email,
    display_name: 'Admin UAT LMS', role: 'admin', status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  const auth = createClient(url, anonKey, options);
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Synthetic login failed.');
  return { id, uid, token: login.data.session.access_token };
}

async function makeStudent(tenant) {
  const suffix = tenant.id.slice(0, 8);
  const grade = await admin.from('tenant_reference_items').insert({ tenant_id: tenant.id,
    domain: 'academic_grade_level', code: `UAT-${suffix}`, name: 'VII', description: 'Jenjang UAT LMS',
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
    registration_id: `UAT-${suffix}`, name: 'Santri UAT LMS', grade: 'VII',
    grade_level_reference_id: grade.data.id, ...identity() });
  if (candidate.error) throw new Error('Synthetic candidate creation failed.');
  const student = await admin.from('students').insert({ id: studentId, tenant_id: tenant.id,
    source_candidate_id: candidateId, nis: String(randomInt(1000000000, 2000000000)),
    name: 'Santri UAT LMS', gender: 'L', grade: 'VII', grade_level_reference_id: grade.data.id,
    class_id: classId, room_id: roomId, status: 'Active', ...identity() });
  if (student.error) throw new Error('Synthetic student creation failed.');
  return { studentId, gradeId: grade.data.id, classId };
}


async function makeAccount(tenant, role, linkedSantriId, modulePermissions = {}) {
  const suffix = randomUUID().slice(0, 12);
  const email = `lms-${suffix}@example.test`;
  const password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenant.id, email,
    display_name: `UAT LMS ${role}`, role, status: 'active', module_permissions: modulePermissions,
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
  const referenceSuffix = owner.id.slice(0, 8);
  const academicReferences = await admin.from('tenant_reference_items').insert([
    { tenant_id: owner.id, domain: 'academic_subject', code: `UAT-SUBJECT-${referenceSuffix}`,
      name: 'Mata Pelajaran UAT', description: 'Referensi jadwal LMS sintetis.',
      status: 'active', created_by_user_id: owner.uid, updated_by_user_id: owner.uid },
    { tenant_id: owner.id, domain: 'academic_curriculum', code: `UAT-CURRICULUM-${referenceSuffix}`,
      name: 'Kurikulum UAT', description: 'Referensi jadwal LMS sintetis.',
      status: 'active', created_by_user_id: owner.uid, updated_by_user_id: owner.uid },
  ]).select('id,domain,name');
  assert.equal(academicReferences.error, null, 'Synthetic academic references creation.');
  const subjectReference = academicReferences.data.find(row => row.domain === 'academic_subject');
  const curriculumReference = academicReferences.data.find(row => row.domain === 'academic_curriculum');
  assert.ok(subjectReference?.id && curriculumReference?.id, 'Synthetic schedule references are available.');
  const learner = await makeAccount(owner, 'santri', studentId);
  const restrictedTeacher = await makeAccount(owner, 'ustadz', undefined, { 'lms.tab.submissions': false });
  const other = await makeTenant();
  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: process.cwd(), windowsHide: true,
    stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_LMS_RUNTIME_ENABLED: 'true', SUPABASE_ACADEMIC_RUNTIME_ENABLED: 'true' } });
  const deadline = Date.now() + 60000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/lms/snapshot');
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


  async function catalog(action, item, token = owner.token, status = 201) {
    return json(await request('/api/lms/catalog/' + action, token, 'POST', { item }), status, action);
  }

  const category = await catalog('category', { name: 'Kategori UAT', description: 'Materi pengujian LMS sintetis.' });
  const courseItem = { clientRequestId: randomUUID(), categoryId: category.id, gradeLevelReferenceId: gradeId,
    title: 'Kursus UAT', description: 'Kursus sintetis', instructorUserId: teacher.uid, status: 'published' };
  const course = await catalog('course', courseItem);
  const courseReplay = await catalog('course', courseItem, owner.token, 200);
  assert.ok(course.id && courseReplay.id === course.id && courseReplay.alreadyApplied);
  await denied(await request('/api/lms/catalog/course', owner.token, 'POST',
    { item: { ...courseItem, title: 'Judul berbeda' } }), 'Changed course request rejected.', 409);
  const otherTeacher = await makeAccount(owner, 'ustadz');
  const otherInstructorCourse = await catalog('course', { ...courseItem, clientRequestId: randomUUID(),
    title: 'Kursus Pengajar Lain', instructorUserId: otherTeacher.uid });
  const schedule = await json(await request('/api/academic/schedule', owner.token, 'POST', { record: {
    clientRequestId: randomUUID(), teacherUserId: teacher.uid, classReferenceId: classId,
    subjectReferenceId: subjectReference.id, curriculumReferenceId: curriculumReference.id,
    day: 'Senin', time: '08:00 - 09:00',
  } }), 201, 'Synthetic academic schedule creation.');
  assert.ok(schedule.id, 'The Academic API returns the persisted schedule ID.');
  const scheduleOptions = await json(await request('/api/academic/records?kind=schedule', owner.token), 200,
    'Academic schedule options for LMS.');
  const persistedSchedule = scheduleOptions.records.find(row => row.id === schedule.id);
  assert.ok(persistedSchedule?.updatedAt, 'The schedule snapshot exposes its optimistic concurrency revision.');
  const scheduleLink = await catalog('instructor-link', { courseId: otherInstructorCourse.id, operation: 'enable',
    scheduleId: schedule.id, expectedUpdatedAt: persistedSchedule.updatedAt }, owner.token, 200);
  assert.equal(scheduleLink.link?.state, 'active', 'Schedule-to-course link is persisted.');
  const linkedSnapshot = await json(await request('/api/lms/snapshot', owner.token), 200,
    'LMS snapshot after linking academic schedule.');
  assert.equal(linkedSnapshot.courses.find(row => row.id === otherInstructorCourse.id)?.instructorUserId, teacher.uid,
    'Linked schedule instructor is projected into the LMS course.');
  const scheduleTeacherUpdate = await admin.from('academic_records').update({ teacher_user_id: otherTeacher.uid,
    updated_by: owner.uid }).eq('tenant_id', owner.id).eq('id', schedule.id);
  assert.equal(scheduleTeacherUpdate.error, null, 'Synthetic schedule teacher update.');
  const synchronizedSnapshot = await json(await request('/api/lms/snapshot', owner.token), 200,
    'LMS snapshot after schedule instructor change.');
  assert.equal(synchronizedSnapshot.courses.find(row => row.id === otherInstructorCourse.id)?.instructorUserId, otherTeacher.uid,
    'Academic schedule instructor changes synchronize into the linked LMS course.');
  const unlinked = await catalog('instructor-link', { courseId: otherInstructorCourse.id, operation: 'disable' }, owner.token, 200);
  assert.equal(unlinked.link, null, 'Schedule link can be removed.');
  const unlinkedSnapshot = await json(await request('/api/lms/snapshot', owner.token), 200,
    'LMS snapshot after unlinking academic schedule.');
  assert.equal(unlinkedSnapshot.courses.find(row => row.id === otherInstructorCourse.id)?.instructorUserId, otherTeacher.uid,
    'Unlinking preserves the current course instructor.');
  const draftCourse = await catalog('course', { ...courseItem, clientRequestId: randomUUID(),
    title: 'Kursus Draf UAT', status: 'draft' });
  const module = await catalog('module', { clientRequestId: randomUUID(), courseId: course.id, title: 'Modul UAT' }, teacher.token);
  const material = await catalog('material', { clientRequestId: randomUUID(), courseId: course.id, moduleId: module.id,
    title: 'Materi UAT', type: 'text', body: 'Materi sintetis', durationSeconds: 120 }, teacher.token);
  const assignment = await catalog('assignment', { clientRequestId: randomUUID(), courseId: course.id, moduleId: module.id,
    title: 'Tugas UAT', instructions: 'Jawab secara sintetis', status: 'published', maxScore: 100 }, teacher.token);
  const draftModule = await catalog('module', { clientRequestId: randomUUID(), courseId: draftCourse.id, title: 'Modul Draf UAT' }, teacher.token);
  const draftMaterial = await catalog('material', { clientRequestId: randomUUID(), courseId: draftCourse.id, moduleId: draftModule.id,
    title: 'Materi Draf UAT', type: 'text', body: 'Materi kursus yang belum terbit.' }, teacher.token);
  const draftAssignment = await catalog('assignment', { clientRequestId: randomUUID(), courseId: draftCourse.id, moduleId: draftModule.id,
    title: 'Tugas Kursus Draf', instructions: 'Tidak boleh diakses peserta.', status: 'published', maxScore: 100 }, teacher.token);
  await catalog('enroll', { courseId: draftCourse.id, studentId }, owner.token);
  const teacherScope = await json(await request('/api/lms/snapshot', teacher.token), 200, 'Instructor course scope.');
  assert.ok(teacherScope.courses.some(row => row.id === course.id));
  assert.ok(teacherScope.courses.some(row => row.id === draftCourse.id));
  assert.ok(!teacherScope.courses.some(row => row.id === otherInstructorCourse.id));
  assert.ok(teacherScope.courses.every(row => row.instructorUserId === ""),
    'Instructor ids are redacted from the Ustadz snapshot by field-level RBAC.');
  await denied(await request('/api/lms/catalog/enroll', teacher.token, 'POST',
    { item: { courseId: course.id, studentId } }), 'Teacher enrollment rejected.', 403);
  const classItem = { courseId: course.id, classId, apply: false };
  const adminSnapshot = await json(await request('/api/lms/snapshot', owner.token), 200, 'Admin class options.');
  assert.ok(adminSnapshot.classes.some(item => item.id === classId));
  assert.equal(adminSnapshot.courses.find(row => row.id === course.id)?.instructorUserId, teacher.uid,
    'Admin with instructor-directory permission can read the course instructor id.');
  const teacherSnapshot = await json(await request('/api/lms/snapshot', teacher.token), 200, 'Teacher class options.');
  assert.equal(teacherSnapshot.classes.length, 0);
  const classPreview = await catalog('enroll-class', classItem, owner.token, 200);
  assert.equal(classPreview.newCount, 1);
  await denied(await request('/api/lms/catalog/enroll-class', teacher.token, 'POST',
    { item: classItem }), 'Teacher bulk enrollment rejected.', 403);
  await denied(await request('/api/lms/catalog/enroll-class', other.token, 'POST',
    { item: classItem }), 'Cross-tenant bulk enrollment rejected.');
  await denied(await request('/api/lms/catalog/enroll-class', owner.token, 'POST',
    { item: { ...classItem, apply: true, fingerprint: '0'.repeat(32) } }), 'Stale roster rejected.', 409);
  const classApply = await catalog('enroll-class', { ...classItem, apply: true, fingerprint: classPreview.fingerprint }, owner.token, 200);
  assert.equal(classApply.added, 1);
  const classReplay = await catalog('enroll-class', { ...classItem, apply: true, fingerprint: classPreview.fingerprint }, owner.token, 200);
  assert.equal(classReplay.added, 0);
  const automaticCourse = await catalog('course', { ...courseItem, clientRequestId: randomUUID(), title: 'Kursus Otomatis UAT' });
  const rule = { courseId: automaticCourse.id, classId, enabled: null };
  assert.equal((await catalog('class-rule', rule, owner.token, 200)).enabled, false);
  await denied(await request('/api/lms/catalog/class-rule', teacher.token, 'POST',
    { item: { ...rule, enabled: true } }), 'Teacher cannot configure class rule.', 403);
  assert.equal((await catalog('class-rule', { ...rule, enabled: true }, owner.token, 200)).enabled, true);
  for (const status of ['inactive', 'active']) {
    const update = await admin.from('students').update({ status }).eq('tenant_id', owner.id).eq('id', studentId);
    assert.equal(update.error, null, 'Synthetic class status update.');
  }
  const automaticEnrollment = await admin.from('lms_enrollments').select('status')
    .eq('tenant_id', owner.id).eq('course_id', automaticCourse.id).eq('student_id', studentId).single();
  assert.equal(automaticEnrollment.error, null);
  assert.equal(automaticEnrollment.data.status, 'active');
  assert.equal((await catalog('class-rule', { ...rule, enabled: false }, owner.token, 200)).enabled, false);
  await denied(await request('/api/lms/catalog/module', other.token, 'POST',
    { item: { clientRequestId: randomUUID(), courseId: course.id, title: 'Modul luar' } }), 'Cross-tenant course rejected.');
  await denied(await request('/api/lms/catalog/category', learner.token, 'POST',
    { item: { name: 'Kategori lain', description: 'Kategori sintetis lain.' } }), 'Student catalog write rejected.', 403);

  await json(await request('/api/lms/progress', learner.token, 'POST',
    { materialId: material.id, positionSeconds: 80, completed: true }), 200, 'Progress saved.');
  await json(await request('/api/lms/progress', learner.token, 'POST',
    { materialId: material.id, positionSeconds: 10, completed: false }), 200, 'Progress replay.');
  await denied(await request('/api/lms/progress', learner.token, 'POST',
    { materialId: material.id, positionSeconds: 121, completed: false }), 'Progress beyond duration rejected.', 400);
  const note = { requestId: randomUUID(), kind: 'note', materialId: material.id, timestampSeconds: 30, text: 'Catatan UAT' };
  const savedNote = await json(await request('/api/lms/learning-records', learner.token, 'POST', note), 201, 'Note saved.');
  const replayNote = await json(await request('/api/lms/learning-records', learner.token, 'POST', note), 200, 'Note replay.');
  assert.ok(savedNote.id && replayNote.id === savedNote.id && replayNote.alreadyApplied);
  await denied(await request('/api/lms/learning-records', learner.token, 'POST',
    { ...note, text: 'Catatan berubah' }), 'Changed note rejected.', 409);
  const submission = { requestId: randomUUID(), responseText: 'Jawaban UAT', resourceUrl: '' };
  const offlineSubmission = { ...submission, offlineScope: { tenantId: owner.id, actorId: learner.uid } };
  const [first, second] = await Promise.all([1, 2].map(async () => json(
    await request(`/api/lms/assignments/${assignment.id}/submissions`, learner.token, 'POST', offlineSubmission), 201, 'Concurrent offline submission.')));
  assert.equal(first.id, second.id);
  assert.deepEqual([first.alreadyApplied, second.alreadyApplied].sort(), [false, true]);
  const submit = first;
  const replay = await json(await request(`/api/lms/assignments/${assignment.id}/submissions`, learner.token, 'POST', offlineSubmission), 201, 'Offline submission replay.');
  assert.ok(submit.id && replay.id === submit.id && replay.alreadyApplied);
  await denied(await request(`/api/lms/assignments/${assignment.id}/submissions`, learner.token, 'POST',
    { ...offlineSubmission, requestId: randomUUID(), responseText: 'Jawaban lama' }), 'Offline overwrite rejected.', 409);
  await denied(await request(`/api/lms/assignments/${assignment.id}/submissions`, learner.token, 'POST',
    { ...offlineSubmission, offlineScope: { tenantId: other.id, actorId: learner.uid } }), 'Wrong offline scope rejected.', 403);
  await denied(await request(`/api/lms/assignments/${assignment.id}/submissions`, learner.token, 'POST',
    { ...submission, responseText: 'Jawaban berubah' }), 'Changed submission rejected.', 409);
  await denied(await request(`/api/lms/assignments/${draftAssignment.id}/submissions`, learner.token, 'POST',
    { requestId: randomUUID(), responseText: 'Percobaan ke kursus draf', resourceUrl: '' }),
    'Published assignment in an unpublished course is unavailable.', 403);
  const expiredAssignment = await catalog('assignment', { clientRequestId: randomUUID(), courseId: course.id, moduleId: module.id,
    title: 'Tugas Lewat Tenggat', instructions: 'Uji batas tenggat.', dueAt: '2000-01-01T00:00:00.000Z', allowLate: false,
    status: 'published', maxScore: 100 }, teacher.token);
  await denied(await request(`/api/lms/assignments/${expiredAssignment.id}/submissions`, learner.token, 'POST',
    { requestId: randomUUID(), responseText: 'Percobaan setelah tenggat', resourceUrl: '' }),
    'Expired assignment rejects late submission.', 409);
  const lateAllowedAssignment = await catalog('assignment', { clientRequestId: randomUUID(), courseId: course.id, moduleId: module.id,
    title: 'Tugas Lewat Tenggat dengan Izin', instructions: 'Uji kebijakan keterlambatan.', dueAt: '2000-01-01T00:00:00.000Z', allowLate: true,
    status: 'published', maxScore: 100 }, teacher.token);
  const lateAllowedSubmission = { requestId: randomUUID(), responseText: 'Pengumpulan terlambat diizinkan', resourceUrl: '' };
  const lateAllowedResult = await json(await request(`/api/lms/assignments/${lateAllowedAssignment.id}/submissions`, learner.token,
    'POST', lateAllowedSubmission), 201, 'Explicitly allowed late submission.');
  const lateAllowedReplay = await json(await request(`/api/lms/assignments/${lateAllowedAssignment.id}/submissions`, learner.token,
    'POST', lateAllowedSubmission), 201, 'Late submission replay.');
  assert.equal(lateAllowedReplay.id, lateAllowedResult.id);
  assert.equal(lateAllowedReplay.alreadyApplied, true);
  await denied(await request(`/api/lms/submissions/${submit.id}/grade`, learner.token, 'PATCH',
    { requestId: randomUUID(), score: 90, feedback: 'UAT' }), 'Student grading rejected.', 403);
  const grade = { requestId: randomUUID(), score: 90, feedback: 'Umpan balik UAT' };
  await json(await request(`/api/lms/submissions/${submit.id}/grade`, teacher.token, 'PATCH', grade), 200, 'Grade saved.');
  const regrade = await json(await request(`/api/lms/submissions/${submit.id}/grade`, teacher.token, 'PATCH', grade), 200, 'Grade replay.');
  assert.equal(regrade.alreadyApplied, true);
  const restrictedTeacherSnapshot = await json(await request('/api/lms/snapshot', restrictedTeacher.token), 200,
    'Per-account submissions-tab override snapshot.');
  assert.equal(restrictedTeacherSnapshot.submissions.length, 0,
    'A per-account tab deny removes submission data from the server response.');
  await denied(await request(`/api/lms/submissions/${submit.id}/grade`, restrictedTeacher.token, 'PATCH',
    { requestId: randomUUID(), score: 91, feedback: 'Izin tab dinonaktifkan.' }),
    'Per-account submissions-tab deny rejects grading.', 403);
  await denied(await request(`/api/lms/submissions/${submit.id}/grade`, other.token, 'PATCH',
    { ...grade, requestId: randomUUID() }), 'Cross-tenant grading rejected.');
  const snapshot = await json(await request('/api/lms/snapshot', learner.token), 200, 'Student snapshot.');
  assert.ok(snapshot.courses.some((row) => row.id === course.id));
  assert.ok(snapshot.courses.some((row) => row.id === automaticCourse.id));
  assert.ok(!snapshot.courses.some((row) => row.id === otherInstructorCourse.id));
  assert.ok(!snapshot.courses.some((row) => row.id === draftCourse.id));
  assert.ok(!snapshot.courses.some((row) => row.modules?.some((courseModule) =>
    courseModule.materials?.some((row) => row.id === draftMaterial.id))));
  assert.ok(!snapshot.assignments.some((row) => row.id === draftAssignment.id));
  assert.ok(snapshot.notes.some((row) => row.id === savedNote.id));
  assert.equal(snapshot.progress.find((row) => row.materialId === material.id)?.positionSeconds, 80);
  assert.equal(snapshot.submissions.find((row) => row.id === submit.id)?.score, 90);
  const otherSnapshot = await json(await request('/api/lms/snapshot', other.token), 200, 'Other snapshot.');
  assert.equal(otherSnapshot.courses.length, 0);
  console.log('VQE LMS UAT passed: catalog, schedule-to-instructor integration, per-account tab filtering, course scope, enrollment, progress, notes, deadline policy, submissions, grading and isolation.');
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}
