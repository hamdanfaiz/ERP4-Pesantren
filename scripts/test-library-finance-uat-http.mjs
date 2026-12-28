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
  let server, failure, serverFailureDetail = '';
  try {
    async function createTenant() {
      const id = randomUUID();
      await insert(admin, 'tenants', { id, slug: 'finance-library-uat-' + id.slice(0, 12), name: 'UAT Keuangan dan Perpustakaan', status: 'active' });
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
    const requester = await createActor(tenant, 'admin');
    const foreign = await createActor(foreignTenant, 'admin');
    const ustadz = await createActor(tenant, 'ustadz');
    const port = await portNumber();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true', SUPABASE_LMS_RUNTIME_ENABLED: 'true',
        SUPABASE_LIBRARY_RUNTIME_ENABLED: 'true', SUPABASE_FINANCE_RUNTIME_ENABLED: 'true' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    server.stderr?.on('data', chunk => {
      for (const line of String(chunk).split(/\r?\n/)) {
        const match = line.match(/(?:Supabase library endpoint failed:|Supabase library request failed:|ERP4 Supabase identity store unavailable)\s*(.*)$/);
        if (match) serverFailureDetail = match[1].slice(0, 240);
      }
    });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/library/snapshot');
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
    const libraryCategory = await ref('library_book_category', 'UAT-LIB', 'Kategori Buku Uji');
    const bookInput = { clientRequestId: randomUUID(), title: 'Buku Uji Integrasi', author: 'Penulis Uji',
      categoryReferenceId: libraryCategory.id, isbn: '', shelf: 'A-1', totalCopies: 1 };
    const book = await call(manager, '/api/library/books', { book: bookInput }, 201);
    const bookReplay = await call(manager, '/api/library/books', { book: bookInput }, 200);
    assert.equal(bookReplay.bookId, book.bookId);
    await call(manager, '/api/library/books', { book: { ...bookInput, title: 'Judul Berbeda' } }, 409);
    const second = await call(manager, '/api/master-data/students', { record: { id: 'UAT-' + randomUUID(),
      name: 'Santri Pembanding Uji', gender: 'L', grade: 'VII', classId: classroom.record.id,
      roomId: room.record.id, buildingId: building.record.id, status: 'Active' } }, 201);
    const loanInput = { clientRequestId: randomUUID(), bookId: book.bookId, studentId,
      borrowedOn: '2026-12-15', dueOn: '2026-12-22' };
    const loan = await call(manager, '/api/library/checkout', { checkout: loanInput }, 201);
    const loanReplay = await call(manager, '/api/library/checkout', { checkout: loanInput }, 200);
    assert.equal(loanReplay.circulationId, loan.circulationId);
    await call(manager, '/api/library/checkout', { checkout: { ...loanInput, clientRequestId: randomUUID(),
      studentId: second.record.supabaseId } }, 409);
    await call(foreign, '/api/library/checkout', { checkout: { ...loanInput, clientRequestId: randomUUID() } }, 404);
    const returnedInput = { clientRequestId: randomUUID(), circulationId: loan.circulationId, returnedOn: '2026-12-16' };
    await call(manager, '/api/library/returns', { return: returnedInput }, 201);
    await call(manager, '/api/library/returns', { return: returnedInput }, 200);
    const library = await call(manager, '/api/library/snapshot', undefined, 200);
    assert.equal(library.books.find(row => row.id === book.bookId)?.availableCopies, 1);
    assert.equal(library.circulations.find(row => row.id === loan.circulationId)?.status, 'Returned');
    const foreignLibrary = await call(foreign, '/api/library/snapshot', undefined, 200);
    assert.ok(!JSON.stringify(foreignLibrary).includes(book.bookId));

    const fee = await ref('finance_fee_type', 'UAT-FEE', 'Biaya Uji');
    const category = await ref('finance_expense_category', 'UAT-EXP', 'Pengeluaran Uji');
    const fineSettings = await call(manager, '/api/library/fines', undefined, 200);
    assert.equal(fineSettings.policy.enabled, false, 'Library fine assessment is disabled by default');
    assert.equal(fineSettings.assessments.length, 0, 'A new tenant starts without fine assessments');
    await call(ustadz, '/api/library/fines', undefined, 403);
    await call(learner, '/api/library/fines', undefined, 403);
    await call(ustadz, '/api/library/fines/policy', { policy: { enabled: true,
      feeTypeReferenceId: fee.id, dailyRate: 1250, graceDays: 1, maximumAmount: 5000,
      expectedVersion: fineSettings.policy.version } }, 403, 'PUT');
    const finePolicyInput = { policy: { enabled: true, feeTypeReferenceId: fee.id,
      dailyRate: 1250, graceDays: 1, maximumAmount: 5000, expectedVersion: fineSettings.policy.version } };
    const savedFinePolicy = await call(manager, '/api/library/fines/policy', finePolicyInput, 200, 'PUT');
    assert.equal(savedFinePolicy.policy.enabled, true, 'Fine policy is persisted');
    assert.equal(savedFinePolicy.policy.version, fineSettings.policy.version + 1, 'Fine policy version advances');
    await call(manager, '/api/library/fines/policy', { policy: { ...finePolicyInput.policy,
      expectedVersion: fineSettings.policy.version } }, 409, 'PUT');
    const lateLoanInput = { clientRequestId: randomUUID(), bookId: book.bookId,
      studentId: second.record.supabaseId, borrowedOn: '2026-12-17', dueOn: '2026-12-22' };
    const lateLoan = await call(manager, '/api/library/checkout', { checkout: lateLoanInput }, 201);
    const lateReturnInput = { clientRequestId: randomUUID(), circulationId: lateLoan.circulationId,
      returnedOn: '2026-12-28' };
    const ustadzReturn = await call(ustadz, '/api/library/returns', { return: lateReturnInput }, 201);
    assert.equal(ustadzReturn.circulationId, lateLoan.circulationId, 'Ustadz can return an assigned library circulation');
    assert.equal(Object.hasOwn(ustadzReturn, 'fineAmount'), false, 'Ustadz return response hides the fine amount');
    assert.equal(Object.hasOwn(ustadzReturn, 'fineAssessmentId'), false, 'Ustadz return response hides the fine assessment id');
    const ustadzReturnReplay = await call(ustadz, '/api/library/returns', { return: lateReturnInput }, 200);
    assert.equal(Object.hasOwn(ustadzReturnReplay, 'fineAmount'), false, 'Return replay also hides the fine amount');
    await call(ustadz, '/api/library/fines', undefined, 403);
    const assessedFineSnapshot = await call(manager, '/api/library/fines', undefined, 200);
    const assessedFine = assessedFineSnapshot.assessments.find(row => row.circulationId === lateLoan.circulationId);
    assert.ok(assessedFine, 'Late return creates a fine assessment for Admin');
    assert.equal(assessedFine.daysLate, 6, 'Fine assessment records days late');
    assert.equal(assessedFine.chargedDays, 5, 'Grace days are subtracted from charged days');
    assert.equal(assessedFine.amount, 5000, 'Configured maximum caps the calculated fine');
    const foreignFines = await call(foreign, '/api/library/fines', undefined, 200);
    assert.equal(foreignFines.assessments.length, 0, 'Fine assessments are tenant-scoped');
    const issueRequestId = randomUUID();
    const issuedFine = await call(manager, `/api/library/fines/${encodeURIComponent(assessedFine.id)}/issue`,
      { clientRequestId: issueRequestId }, 201);
    assert.equal(issuedFine.amount, assessedFine.amount, 'Issued amount matches the frozen assessment');
    const issuedFineReplay = await call(manager, `/api/library/fines/${encodeURIComponent(assessedFine.id)}/issue`,
      { clientRequestId: issueRequestId }, 201);
    assert.equal(issuedFineReplay.financeBillId, issuedFine.financeBillId, 'Fine issuance retry links the same Finance bill');
    let fineFinance = await call(manager, '/api/finance/snapshot', undefined, 200);
    const fineBill = fineFinance.bills.find(row => row.id === issuedFine.financeBillId);
    assert.ok(fineBill, 'Fine issuance creates a standard Finance bill');
    assert.equal(fineBill.status, 'unpaid', 'Issuing a fine does not record payment');
    assert.equal(fineFinance.ledger.some(row => row.sourceId === fineBill.id), false,
      'Fine issuance does not post a finance_ledger receipt');
    const fineSettlement = { clientRequestId: randomUUID(), billId: fineBill.id,
      action: 'settle', methodOrReason: 'Tunai Uji Denda' };
    await call(manager, '/api/finance/bills/review', { review: fineSettlement }, 200);
    await call(manager, '/api/finance/bills/review', { review: fineSettlement }, 200);
    fineFinance = await call(manager, '/api/finance/snapshot', undefined, 200);
    assert.equal(fineFinance.bills.find(row => row.id === fineBill.id)?.status, 'paid',
      'Fine bill is settled by the existing Finance workflow');
    assert.equal(fineFinance.ledger.filter(row => row.sourceId === fineBill.id).length, 1,
      'Finance settlement posts exactly one ledger entry');
    const waiverLoanInput = { clientRequestId: randomUUID(), bookId: book.bookId,
      studentId, borrowedOn: '2026-12-17', dueOn: '2026-12-22' };
    const waiverLoan = await call(manager, '/api/library/checkout', { checkout: waiverLoanInput }, 201);
    const waiverReturnInput = { clientRequestId: randomUUID(), circulationId: waiverLoan.circulationId,
      returnedOn: '2026-12-24' };
    await call(ustadz, '/api/library/returns', { return: waiverReturnInput }, 201);
    const waiverAssessment = (await call(manager, '/api/library/fines', undefined, 200)).assessments
      .find(row => row.circulationId === waiverLoan.circulationId);
    assert.ok(waiverAssessment, 'Second late return creates a fine that can be waived before issuance');
    assert.equal(waiverAssessment.amount, 1250, 'Fine uses the tenant daily rate for the charged days');
    const waiverFineRequest = { clientRequestId: randomUUID(), reason: 'Pengecualian uji integrasi' };
    const waivedFine = await call(manager, `/api/library/fines/${encodeURIComponent(waiverAssessment.id)}/waive`,
      waiverFineRequest, 201);
    assert.equal(waivedFine.status, 'waived', 'Fine waiver is persisted');
    const waivedFineReplay = await call(manager, `/api/library/fines/${encodeURIComponent(waiverAssessment.id)}/waive`,
      waiverFineRequest, 201);
    assert.deepEqual(waivedFineReplay, waivedFine, 'Fine waiver retry returns its recorded result');
    fineFinance = await call(manager, '/api/finance/snapshot', undefined, 200);
    assert.equal(fineFinance.bills.some(row => row.period === waiverAssessment.financePeriod), false,
      'Waiving an assessed fine does not create a Finance bill');
    const finalFineSnapshot = await call(manager, '/api/library/fines', undefined, 200);
    assert.equal(finalFineSnapshot.assessments.find(row => row.id === waiverAssessment.id)?.status, 'waived');
    assert.equal(finalFineSnapshot.assessments.find(row => row.id === waiverAssessment.id)?.waiverReason,
      waiverFineRequest.reason, 'Waiver reason is recorded for review');
    const finalFinePolicy = await call(manager, '/api/library/fines/policy', { policy: {
      ...savedFinePolicy.policy, enabled: false, feeTypeReferenceId: '', dailyRate: 0,
      graceDays: 0, maximumAmount: null, expectedVersion: savedFinePolicy.policy.version,
    } }, 200, 'PUT');
    assert.equal(finalFinePolicy.policy.enabled, false, 'Admin can disable future fine assessment');
    assert.equal(finalFinePolicy.policy.feeTypeReferenceId, null, 'Disabled policy clears the fee reference');
    const unitId = randomUUID();
    await insert(admin, 'organization_units', { id: unitId, tenant_id: tenant, code: 'UAT-UNIT',
      name: 'Unit Uji Keuangan', unit_type: 'lainnya', status: 'active',
      created_by_user_id: manager.uid, updated_by_user_id: manager.uid });
    const batch = { clientRequestId: randomUUID(), items: [{ studentId, feeTypeReferenceId: fee.id,
      period: 'Periode Uji', amount: 150000 }] };
    const bills = await call(manager, '/api/finance/bills', { batch }, 201);
    assert.equal(bills.created, 1);
    const billsReplay = await call(manager, '/api/finance/bills', { batch }, 201);
    assert.equal(billsReplay.created, 1);
    await call(manager, '/api/finance/bills', { batch: { ...batch, items: [{ ...batch.items[0], amount: 160000 }] } }, 409);
    const expense = { clientRequestId: randomUUID(), unitId, categoryReferenceId: category.id,
      description: 'Pengeluaran uji integrasi', amount: 25000, expenseDate: '2026-12-15' };
    const submitted = await call(requester, '/api/finance/expenses', { expense }, 201);
    const submittedReplay = await call(requester, '/api/finance/expenses', { expense }, 201);
    assert.equal(submittedReplay.expenseId, submitted.expenseId);
    const review = { clientRequestId: randomUUID(), expenseId: submitted.expenseId, action: 'approve' };
    await call(requester, '/api/finance/expenses/review', { review }, 403);
    await call(foreign, '/api/finance/expenses/review', { review: { ...review, clientRequestId: randomUUID() } }, 404);
    await call(manager, '/api/finance/expenses/review', { review }, 200);
    await call(manager, '/api/finance/expenses/review', { review }, 200);
    const finance = await call(manager, '/api/finance/snapshot', undefined, 200);
    const issuedBill = finance.bills.find(row => row.santriId === studentId);
    assert.ok(issuedBill, 'Issued bill is visible');
    const settlement = { clientRequestId: randomUUID(), billId: issuedBill.id, action: 'settle', methodOrReason: 'Tunai Uji' };
    await call(manager, '/api/finance/bills/review', { review: settlement }, 200);
    await call(manager, '/api/finance/bills/review', { review: settlement }, 200);
    const settled = await call(manager, '/api/finance/snapshot', undefined, 200);
    assert.equal(settled.bills.find(row => row.id === issuedBill.id)?.status, 'paid', 'Bill settled');
    assert.equal(settled.ledger.filter(row => row.sourceId === issuedBill.id).length, 1, 'Settlement posts once');
    assert.equal(finance.expenses.find(row => row.id === submitted.expenseId)?.status, 'approved');
    assert.equal(finance.ledger.filter(row => row.sourceId === submitted.expenseId).length, 1);

    const waiverBatch = { clientRequestId: randomUUID(), items: [{ studentId, feeTypeReferenceId: fee.id,
      period: 'Periode Uji Pembebasan', amount: 75000 }] };
    await call(manager, '/api/finance/bills', { batch: waiverBatch }, 201);
    const waiverBill = (await call(manager, '/api/finance/snapshot', undefined, 200)).bills
      .find(row => row.period === waiverBatch.items[0].period);
    assert.ok(waiverBill, 'Unpaid bill is available for waiver review');
    const policyCode = 'UAT-WVR-' + randomUUID().slice(0, 8);
    const policy = await call(manager, '/api/finance/waivers', { requestId: randomUUID(), payload: {
      action: 'create_policy', code: policyCode, name: 'Beasiswa Uji Integrasi',
      feeTypeId: fee.id, startsOn: '2000-01-01', endsOn: '2099-12-31',
    } }, 200);
    assert.equal(policy.action, 'create_policy', 'Waiver policy is created through the authenticated API');
    const waiverRequest = await call(requester, '/api/finance/waivers', { requestId: randomUUID(), payload: {
      action: 'request', billId: waiverBill.id, policyId: policy.id, reason: 'Beasiswa sintetis untuk uji',
    } }, 200);
    assert.equal(waiverRequest.action, 'request', 'Waiver request is submitted by a separate actor');
    const pendingWaiver = await call(manager, '/api/finance/waivers', undefined, 200);
    assert.ok(pendingWaiver.policies.some(row => row.id === policy.id && row.code === policyCode),
      'Waiver policy is read back through the authenticated API');
    assert.equal(pendingWaiver.requests.find(row => row.id === waiverRequest.id)?.status, 'pending');
    await call(learner, '/api/finance/waivers', { requestId: randomUUID(), payload: {
      action: 'approve', id: waiverRequest.id, reason: 'Tidak berwenang',
    } }, 403);
    const approvalPayload = { action: 'approve', id: waiverRequest.id, reason: 'Dokumen sintetis diperiksa' };
    const approvalRequestId = randomUUID();
    const approvedWaiver = await call(manager, '/api/finance/waivers', {
      requestId: approvalRequestId, payload: approvalPayload,
    }, 200);
    assert.equal(approvedWaiver.action, 'approve', 'A different authorized actor approves the waiver');
    assert.deepEqual(await call(manager, '/api/finance/waivers', {
      requestId: approvalRequestId, payload: approvalPayload,
    }, 200), approvedWaiver, 'Waiver approval retry returns the same result');
    const afterWaiver = await call(manager, '/api/finance/snapshot', undefined, 200);
    assert.equal(afterWaiver.bills.find(row => row.id === waiverBill.id)?.status, 'waived', 'Approved bill is waived');
    assert.equal(afterWaiver.ledger.filter(row => row.sourceId === waiverBill.id).length, 0,
      'A full waiver does not create a cash receipt or payment ledger entry');
    const approvedWaivers = await call(manager, '/api/finance/waivers', undefined, 200);
    assert.equal(approvedWaivers.requests.find(row => row.id === waiverRequest.id)?.status, 'approved',
      'Approval status is persisted and read back');
    const foreignWaivers = await call(foreign, '/api/finance/waivers', undefined, 200);
    assert.equal(foreignWaivers.policies.length, 0, 'Waiver policies are tenant-scoped');
    assert.equal(foreignWaivers.requests.length, 0, 'Waiver requests are tenant-scoped');

    const lock = { clientRequestId: randomUUID(), locked: true };
    await call(manager, '/api/finance/lock', { lock }, 200);
    await call(requester, '/api/finance/expenses', { expense: { ...expense, clientRequestId: randomUUID() } }, 423);
    await call(manager, '/api/finance/lock', { lock: { clientRequestId: randomUUID(), locked: false } }, 200);
    const foreignFinance = await call(foreign, '/api/finance/snapshot', undefined, 200);
    assert.equal(foreignFinance.bills.length, 0);
    assert.equal(foreignFinance.ledger.length, 0);
    console.log('Library circulation and finance transactional UAT passed.');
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
  if (failure && serverFailureDetail) {
    const detail = serverFailureDetail
      .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[redacted-id]');
    failure = new Error((failure instanceof Error ? failure.message : 'UAT failed') + ' [server: ' + detail + ']');
  }
  if (failure) throw failure;
}
main().catch(error => {
  console.error('Library and finance UAT failed: ' + String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]').slice(0, 240));
  process.exitCode = 1;
});
