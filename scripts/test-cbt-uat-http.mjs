import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Synthetic runtime UAT for isolated local CI or explicitly configured VQE staging.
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
  const result = await admin.from('tenants').insert({
    id, slug: 'cbt-uat-' + id.slice(0, 12), name: 'UAT CBT Sintetis', status: 'active',
  });
  if (result.error) throw new Error('Synthetic tenant creation failed.');
  tenantIds.push(id);
  return { id };
}

async function makeAccount(tenant, role, studentId) {
  const suffix = randomUUID().slice(0, 12);
  const email = 'cbt-' + suffix + '@example.test';
  const password = 'Uat-' + randomUUID() + '-Aa1!';
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({
    user_id: uid, tenant_id: tenant.id, email, display_name: 'UAT CBT ' + role,
    role, status: 'active', module_permissions: {}, ...(studentId ? { linked_santri_id: studentId } : {}),
  });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  const auth = createClient(url, anonKey, options);
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Synthetic login failed.');
  return { uid, token: login.data.session.access_token };
}

async function reference(tenant, actor, domain, name, extra = {}) {
  const result = await admin.from('tenant_reference_items').insert({
    tenant_id: tenant.id, domain, code: 'UAT-' + randomUUID().slice(0, 8),
    name, description: 'Referensi sintetis CBT', status: 'active',
    created_by_user_id: actor.uid, updated_by_user_id: actor.uid, ...extra,
  }).select('id').single();
  if (result.error) throw new Error('Synthetic reference creation failed: ' + domain);
  return result.data.id;
}

async function makeStudent(tenant, gradeId) {
  const suffix = randomUUID().slice(0, 8);
  const identity = () => ({ nik_ciphertext: '\\x' + randomBytes(44).toString('hex'),
    nik_fingerprint: '\\x' + randomBytes(32).toString('hex') });
  const candidateId = randomUUID();
  const studentId = randomUUID();
  const candidate = await admin.from('candidates').insert({ id: candidateId, tenant_id: tenant.id,
    registration_id: 'UAT-' + suffix, name: 'Santri UAT CBT', grade: 'VII',
    grade_level_reference_id: gradeId, ...identity() });
  if (candidate.error) throw new Error('Synthetic candidate creation failed.');
  const student = await admin.from('students').insert({ id: studentId, tenant_id: tenant.id,
    source_candidate_id: candidateId, nis: String(randomInt(1000000000, 2000000000)),
    name: 'Santri UAT CBT', gender: 'L', grade: 'VII', grade_level_reference_id: gradeId,
    status: 'Active', ...identity() });
  if (student.error) throw new Error('Synthetic student creation failed.');
  return studentId;
}

try {
  const tenant = await makeTenant();
  const owner = await makeAccount(tenant, 'admin');
  const gradeId = await reference(tenant, owner, 'academic_grade_level', 'VII', { nis_grade_code: '07' });
  const subjectId = await reference(tenant, owner, 'academic_subject', 'Fikih UAT');
  const templateId = await reference(tenant, owner, 'cbt_question_template', 'Paket UAT');
  const studentId = await makeStudent(tenant, gradeId);
  const peerId = await makeStudent(tenant, gradeId);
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
      SUPABASE_CBT_RUNTIME_ENABLED: 'true' },
  });
  const deadline = Date.now() + 60000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/cbt/admin');
      ready = response.status === 401;
      await response.body?.cancel();
      if (ready) break;
    } catch { /* Wait for the local server. */ }
    await delay(250);
  }
  assert.ok(ready, 'Local CBT test server did not start.');

  async function request(path, token, method = 'GET', body) {
    return fetch(origin + path, { method, redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  async function json(response, status, label) {
    assert.equal(response.status, status, label);
    return response.json();
  }
  async function denied(response, status, label) {
    assert.ok(response.status >= 400 && response.status < 500, label);
    if (status) assert.equal(response.status, status, label);
    await response.body?.cancel();
  }
  const question = (text) => ({ subjectReferenceId: subjectId, gradeLevelReferenceId: gradeId,
    templateReferenceId: templateId, text, options: ['Pilihan A', 'Pilihan B'],
    correctAnswer: 0, explanation: 'Pembahasan sintetis', difficulty: 'Easy', tags: ['UAT'] });
  const q1 = { clientRequestId: randomUUID(), question: question('Soal UAT pertama') };
  const first = await json(await request('/api/cbt/questions', owner.token, 'POST', q1), 201, 'Question created.');
  const linked = await admin.from('cbt_questions')
    .select('subject_reference_id,grade_level_reference_id,template_reference_id')
    .eq('tenant_id', tenant.id).eq('id', first.id).single();
  assert.ok(!linked.error && linked.data, 'Question references readable.');
  assert.deepEqual(linked.data, { subject_reference_id: subjectId,
    grade_level_reference_id: gradeId, template_reference_id: templateId });
  const repeated = await json(await request('/api/cbt/questions', owner.token, 'POST', q1), 200, 'Question replayed.');
  assert.ok(first.id && repeated.id === first.id && repeated.alreadyApplied);
  await denied(await request('/api/cbt/questions', owner.token, 'POST',
    { ...q1, question: question('Soal berubah') }), 409, 'Changed question request rejected.');
  const second = await json(await request('/api/cbt/questions', owner.token, 'POST',
    { clientRequestId: randomUUID(), question: question('Soal UAT kedua') }), 201, 'Second question created.');
  await denied(await request('/api/cbt/questions', student.token, 'POST', q1), 403, 'Student cannot manage questions.');

  const now = Date.now();
  const exam = { clientRequestId: randomUUID(), title: 'Ujian UAT CBT', subjectReferenceId: subjectId,
    gradeLevelReferenceId: gradeId, startsAt: new Date(now - 60000).toISOString(),
    endsAt: new Date(now + 3600000).toISOString(), durationMinutes: 30, passingScore: 75,
    correctPoints: 1, wrongPoints: 0, blankPoints: 0, shuffleQuestions: false, status: 'published',
    questionIds: [first.id, second.id], studentIds: [studentId] };
  const created = await json(await request('/api/cbt/exams', owner.token, 'POST', { exam }), 201, 'Exam created.');
  const examReplay = await json(await request('/api/cbt/exams', owner.token, 'POST', { exam }), 200, 'Exam replayed.');
  assert.ok(created.id && examReplay.id === created.id && examReplay.alreadyApplied);
  await denied(await request('/api/cbt/exams', owner.token, 'POST',
    { exam: { ...exam, title: 'Ujian berubah' } }), 409, 'Changed exam request rejected.');
  await denied(await request('/api/cbt/exams', otherAdmin.token, 'POST',
    { exam: { ...exam, clientRequestId: randomUUID() } }), 400, 'Foreign references rejected.');
  const snapshot = await json(await request('/api/cbt/student', student.token), 200, 'Student exams listed.');
  assert.ok(snapshot.exams.some((row) => row.id === created.id));
  const peerSnapshot = await json(await request('/api/cbt/student', peer.token), 200, 'Peer exams listed.');
  assert.equal(peerSnapshot.exams.length, 0);
  await denied(await request('/api/cbt/exams/' + created.id + '/start', peer.token, 'POST'), 404, 'Unassigned student rejected.');
  const started = await json(await request('/api/cbt/exams/' + created.id + '/start', student.token, 'POST'), 200, 'Attempt started.');
  assert.ok(started.attemptId && started.serverNow && Date.parse(started.expiresAt) > Date.parse(started.serverNow));
  assert.equal(started.questions.length, 2);
  assert.ok(started.questions.every((row) => !('correctAnswer' in row) && !('correct_answer' in row) && !('explanation' in row)));
  const resumed = await json(await request('/api/cbt/exams/' + created.id + '/start', student.token, 'POST'), 200, 'Attempt resumed.');
  assert.equal(resumed.attemptId, started.attemptId);
  const attempt = '/api/cbt/attempts/' + started.attemptId;
  await denied(await request(attempt + '/answers', peer.token, 'PUT', { answers: { [first.id]: 0 }, expectedAnswers: {} }), 404, 'Peer save rejected.');
  await denied(await request(attempt + '/submit', peer.token, 'POST', { expectedAnswers: {} }), 404, 'Peer submission rejected.');
  await denied(await request(attempt + '/answers', student.token, 'PUT', { answers: { [randomUUID()]: 0 }, expectedAnswers: {} }), 400, 'Unknown question rejected.');
  await denied(await request(attempt + '/answers', student.token, 'PUT', { answers: { [first.id]: 9 }, expectedAnswers: {} }), 400, 'Invalid option rejected.');
  const competing = await Promise.all([0, 1].map((option) =>
    request(attempt + '/answers', student.token, 'PUT', { answers: { [first.id]: option }, expectedAnswers: {} })));
  assert.deepEqual(competing.map((response) => response.status).sort(), [200, 409], 'Only one competing device may save.');
  const winningOption = competing[0].status === 200 ? 0 : 1;
  const winningAnswers = { [first.id]: winningOption };
  const finalAnswers = { [first.id]: 0, [second.id]: 1 };
  const saved = await json(await request(attempt + '/answers', student.token, 'PUT',
    { answers: finalAnswers, expectedAnswers: winningAnswers }), 200, 'Answers saved.');
  assert.equal(saved.saved, true);
  await json(await request(attempt + '/answers', student.token, 'PUT',
    { answers: finalAnswers, expectedAnswers: winningAnswers }), 200, 'Lost response replay is safe.');
  await denied(await request(attempt + '/answers', student.token, 'PUT',
    { answers: { [first.id]: 1 }, expectedAnswers: {} }), 409, 'Stale device save rejected.');
  await denied(await request(attempt + '/submit', student.token, 'POST', { expectedAnswers: {} }), 409, 'Stale submission rejected.');
  const restored = await json(await request('/api/cbt/exams/' + created.id + '/start', student.token, 'POST'), 200, 'Saved answers restored.');
  assert.deepEqual(restored.answers, { [first.id]: 0, [second.id]: 1 });
  const [resuming, submitting] = await Promise.all([
    request('/api/cbt/exams/' + created.id + '/start', student.token, 'POST'),
    request(attempt + '/submit', student.token, 'POST', { expectedAnswers: finalAnswers }),
  ]);
  assert.ok([200, 409].includes(resuming.status), 'Concurrent resume returns an active or closed attempt.');
  await resuming.body?.cancel();
  const submitted = await json(submitting, 200, 'Attempt submitted without a lock-order conflict.');
  assert.equal(submitted.submitted, true);
  assert.equal(Number(submitted.score), 50);
  assert.equal(submitted.passed, false);
  assert.equal(submitted.correct, 1);
  assert.equal(submitted.wrong, 1);
  assert.equal(submitted.blank, 0);
  const resubmitted = await json(await request(attempt + '/submit', student.token, 'POST', { expectedAnswers: finalAnswers }), 200, 'Submission replayed.');
  assert.deepEqual(resubmitted, submitted);
  await denied(await request(attempt + '/answers', student.token, 'PUT',
    { answers: { [first.id]: 0 }, expectedAnswers: finalAnswers }), 409, 'Submitted attempt cannot be changed.');
  const final = await json(await request('/api/cbt/student', student.token), 200, 'Result read back.');
  const result = final.exams.find((row) => row.id === created.id);
  assert.ok(result && result.status === 'completed' && result.submittedAt);
  assert.equal(result.score, 50);
  assert.equal(result.passed, false);
  console.log('Synthetic CBT UAT passed: question/exam replay, attempt, autosave, grading, and isolation.');
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}

