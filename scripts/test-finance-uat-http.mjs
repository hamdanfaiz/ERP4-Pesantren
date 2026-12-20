import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { tsImport } from 'tsx/esm/api';
import { getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Explicit staging opt-in. Isolate synthetic tenants and accounts even on failure.
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assert.equal(target, 'staging');
const { buildFinanceStudentStatement } = await tsImport('../src/lib/financeStudentStatement.ts', import.meta.url);
const { tenantDate } = await tsImport('../src/lib/tenantTimeZone.ts', import.meta.url);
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
  const result = await admin.from('tenants').insert({ id, slug: 'finance-uat-' + id.slice(0, 12),
    name: 'UAT Keuangan Sintetis', status: 'active' });
  if (result.error) throw new Error('Synthetic tenant creation failed.');
  tenantIds.push(id);
  return { id };
}

async function makeAccount(tenant, role, studentId) {
  const email = 'finance-' + randomUUID().slice(0, 12) + '@example.test';
  const password = 'Uat-' + randomUUID() + '-Aa1!';
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  userIds.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenant.id, email,
    display_name: 'UAT Keuangan ' + role, role, status: 'active', module_permissions: {},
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
    registration_id: 'UAT-' + randomUUID().slice(0, 8), name: 'Santri UAT Keuangan', grade: 'VII',
    grade_level_reference_id: gradeId, ...identity() });
  if (candidate.error) throw new Error('Synthetic candidate creation failed (' + candidate.error.code + ').');
  const result = await admin.from('students').insert({ id, tenant_id: tenant.id,
    source_candidate_id: candidateId, nis: String(randomInt(1000000000, 2000000000)), name: 'Santri UAT Keuangan', gender: 'L',
    grade: 'VII', grade_level_reference_id: gradeId, status: 'Active', ...identity() });
  if (result.error) throw new Error('Synthetic student creation failed (' + result.error.code + ').');
  return id;
}

try {
  const tenant = await makeTenant();
  const owner = await makeAccount(tenant, 'admin');
  const reviewer = await makeAccount(tenant, 'admin');
  const grade = await admin.from('tenant_reference_items').insert({ tenant_id: tenant.id,
    domain: 'academic_grade_level', code: 'UAT-' + randomUUID().slice(0, 8), name: 'VII', description: 'Referensi sintetis',
    status: 'active', nis_grade_code: '07', created_by_user_id: owner.uid, updated_by_user_id: owner.uid }).select('id').single();
  if (grade.error || !grade.data) throw new Error('Synthetic grade creation failed.');
  const studentId = await makeStudent(tenant, grade.data.id);
  const student = await makeAccount(tenant, 'santri', studentId);
  const other = await makeTenant();
  const otherAdmin = await makeAccount(other, 'admin');
  async function reference(domain, name) {
    const result = await admin.from('tenant_reference_items').insert({ tenant_id: tenant.id, domain,
      code: 'UAT-' + randomUUID().slice(0, 8), name, description: 'Referensi sintetis', status: 'active',
      created_by_user_id: owner.uid, updated_by_user_id: owner.uid }).select('id').single();
    if (result.error || !result.data) throw new Error('Synthetic reference failed: ' + domain);
    return result.data.id;
  }
  const feeId = await reference('finance_fee_type', 'SPP UAT');
  const expenseCategory = await reference('finance_expense_category', 'Operasional UAT');
  const unit = await admin.from('organization_units').insert({ tenant_id: tenant.id, code: 'UAT',
    name: 'Unit UAT', unit_type: 'pesantren', status: 'active', created_by_user_id: owner.uid,
    updated_by_user_id: owner.uid }).select('id').single();
  if (unit.error || !unit.data) throw new Error('Synthetic unit creation failed.');
  const port = await availablePort();
  const origin = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(), windowsHide: true, stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_FINANCE_RUNTIME_ENABLED: 'true' },
  });
  const deadline = Date.now() + 60000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/finance/snapshot');
      ready = response.status === 401;
      await response.body?.cancel();
      if (ready) break;
    } catch { /* Wait for the local server. */ }
    await delay(250);
  }
  assert.ok(ready, 'Local finance test server did not start.');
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
  const batch = { clientRequestId: randomUUID(), items: [{ studentId, feeTypeReferenceId: feeId, period: 'UAT Desember', amount: 125000 }] };
  const bill = await json(await request('/api/finance/bills', owner.token, 'POST', { batch }), 201, 'Bill created.');
  assert.equal(bill.created, 1);
  const repeated = await json(await request('/api/finance/bills', owner.token, 'POST', { batch }), 201, 'Bill replayed.');
  assert.deepEqual(repeated, bill);
  await denied(await request('/api/finance/bills', owner.token, 'POST', { batch: { ...batch, items: [{ ...batch.items[0], amount: 125001 }] } }), 409, 'Conflicting bill rejected.');
  await denied(await request('/api/finance/bills', student.token, 'POST', { batch }), 403, 'Student cannot issue bills.');
  await denied(await request('/api/finance/bills', otherAdmin.token, 'POST', { batch: { ...batch, clientRequestId: randomUUID() } }), 400, 'Foreign fee reference rejected.');
  const snapshot = await json(await request('/api/finance/snapshot', owner.token), 200, 'Finance snapshot read.');
  assert.equal(snapshot.bills.length, 1);
  const billId = snapshot.bills[0].id;
  const settle = { billId, action: 'settle', methodOrReason: 'Tunai UAT', clientRequestId: randomUUID() };
  const paid = await json(await request('/api/finance/bills/review', reviewer.token, 'POST', { review: settle }), 200, 'Bill settled.');
  assert.equal(paid.status, 'paid');
  const paidAgain = await json(await request('/api/finance/bills/review', reviewer.token, 'POST', { review: settle }), 200, 'Settlement replayed.');
  assert.deepEqual(paidAgain, paid);
  await denied(await request('/api/finance/bills/review', otherAdmin.token, 'POST', { review: { ...settle, clientRequestId: randomUUID() } }), 404, 'Foreign bill rejected.');
  const cashierBatch = { clientRequestId: randomUUID(), items: [
    { studentId, feeTypeReferenceId: feeId, period: 'Loket A', amount: 100000 },
    { studentId, feeTypeReferenceId: feeId, period: 'Loket B', amount: 150000 },
  ] };
  await json(await request('/api/finance/bills', owner.token, 'POST', { batch: cashierBatch }), 201, 'Cashier bills issued.');
  const cashierSnapshot = await json(await request('/api/finance/snapshot', owner.token), 200, 'Cashier bills read.');
  const cashier = { billIds: cashierSnapshot.bills.filter(b => ['Loket A', 'Loket B'].includes(b.period)).map(b => b.id),
    total: 250000, tendered: 300000, clientRequestId: randomUUID() };
  assert.equal(cashier.billIds.length, 2);
  await denied(await request('/api/finance/bills/cashier', student.token, 'POST', { cashier }), 403, 'Student cannot settle cashier.');
  await denied(await request('/api/finance/bills/cashier', otherAdmin.token, 'POST', { cashier }), 404, 'Foreign cashier bills rejected.');
  const cashResult = await json(await request('/api/finance/bills/cashier', reviewer.token, 'POST', { cashier }), 200, 'Cashier settled.');
  assert.equal(cashResult.change, 50000);
  assert.equal(cashResult.receipts.length, 2);
  assert.deepEqual(await json(await request('/api/finance/bills/cashier', reviewer.token, 'POST', { cashier }), 200, 'Cashier replayed.'), cashResult);
  await denied(await request('/api/finance/bills/cashier', reviewer.token, 'POST', { cashier: { ...cashier, tendered: 310000 } }), 409, 'Conflicting cashier replay rejected.');
  const statementSnapshot = await json(await request('/api/finance/snapshot', owner.token), 200, 'Statement source read.');
  const subject = statementSnapshot.bills.find(row => row.id === billId).subjectKey;
  const businessDate = tenantDate(new Date(), 'Asia/Jakarta');
  const statement = buildFinanceStudentStatement(statementSnapshot.bills, statementSnapshot.ledger, subject,
    '2000-01-01', businessDate, businessDate, 'Asia/Jakarta');
  assert.equal(statement.payments, 375000, 'Statement reconciles three synthetic receipts.');
  assert.equal(statement.closing, 0, 'Statement closing balance.');
  const expense = { categoryReferenceId: expenseCategory, description: 'Pengeluaran sintetis', unitId: unit.data.id,
    amount: 50000, expenseDate: '2026-12-15', clientRequestId: randomUUID() };
  const offlineScope = { tenantId: tenant.id, actorId: owner.uid };
  await denied(await request('/api/finance/expenses', owner.token, 'POST', {
    expense, offlineScope: { ...offlineScope, actorId: reviewer.uid },
  }), 403, 'Expense replay under another account rejected.');
  await denied(await request('/api/finance/expenses', owner.token, 'POST', {
    expense, offlineScope: { ...offlineScope, tenantId: other.id },
  }), 403, 'Expense replay under another tenant rejected.');
  const created = await json(await request('/api/finance/expenses', owner.token, 'POST', { expense, offlineScope }), 201, 'Expense created.');
  const expenseAgain = await json(await request('/api/finance/expenses', owner.token, 'POST', { expense, offlineScope }), 201, 'Expense replayed.');
  assert.equal(expenseAgain.expenseId, created.expenseId);
  const review = { expenseId: created.expenseId, action: 'approve', clientRequestId: randomUUID() };
  await denied(await request('/api/finance/expenses/review', owner.token, 'POST', { review }), 403, 'Self approval rejected.');
  const approved = await json(await request('/api/finance/expenses/review', reviewer.token, 'POST', { review }), 200, 'Expense approved.');
  assert.equal(approved.status, 'approved');
  const approvalAgain = await json(await request('/api/finance/expenses/review', reviewer.token, 'POST', { review }), 200, 'Approval replayed.');
  assert.deepEqual(approvalAgain, approved);
  const final = await json(await request('/api/finance/snapshot', owner.token), 200, 'Finance read back.');
  assert.equal(final.bills.find((row) => row.id === billId)?.status, 'paid');
  assert.equal(final.expenses.find((row) => row.id === created.expenseId)?.status, 'approved');
  assert.equal(final.ledger.filter((row) => row.sourceId === billId && row.type === 'income').length, 1);
  assert.equal(final.ledger.filter((row) => row.sourceId === created.expenseId && row.type === 'expense' && row.unitId === unit.data.id).length, 1);
  const discounted = { clientRequestId: randomUUID(), items: [{ ...batch.items[0], period: 'UAT Beasiswa', amount: 100000 }],
    discount: { amount: 25000, reason: 'scholarship' } };
  const issued = await json(await request('/api/finance/bills', owner.token, 'POST', { batch: discounted }), 201, 'Scholarship issued.');
  assert.equal(issued.created, 1);
  assert.deepEqual(await json(await request('/api/finance/bills', owner.token, 'POST', { batch: discounted }), 201, 'Scholarship replayed.'), issued);
  await denied(await request('/api/finance/bills', owner.token, 'POST', { batch: { ...discounted, discount: { amount: 20000, reason: 'scholarship' } } }), 409, 'Changed scholarship rejected.');
  await denied(await request('/api/finance/bills', owner.token, 'POST', { batch: { ...discounted, clientRequestId: randomUUID(), discount: { amount: 100000, reason: 'discount' } } }), 400, 'Invalid discount rejected.');
  const withDiscount = await json(await request('/api/finance/snapshot', owner.token), 200, 'Scholarship read back.');
  const discountedBill = withDiscount.bills.find((row) => row.period === 'UAT Beasiswa');
  assert.equal(discountedBill?.amount, 75000);
  assert.deepEqual(discountedBill?.discount, { grossAmount: 100000, amount: 25000, reason: 'scholarship' });
  const installment = { billId: discountedBill.id, amount: 25000, clientRequestId: randomUUID() };
  await denied(await request('/api/finance/bills/installment-payment', student.token, 'POST', { payment: installment }), 403, 'Student cannot record payment.');
  await denied(await request('/api/finance/bills/installment-payment', otherAdmin.token, 'POST', { payment: installment }), 404, 'Foreign installment rejected.');
  const partial = await json(await request('/api/finance/bills/installment-payment', reviewer.token, 'POST', { payment: installment }), 200, 'Partial payment recorded.');
  assert.equal(partial.status, 'partial');
  assert.equal(partial.remaining, 50000);
  assert.deepEqual(await json(await request('/api/finance/bills/installment-payment', reviewer.token, 'POST', { payment: installment }), 200, 'Payment replayed.'), partial);
  await denied(await request('/api/finance/bills/installment-payment', reviewer.token, 'POST', { payment: { ...installment, amount: 26000 } }), 409, 'Conflicting payment rejected.');
  const finalPayment = await json(await request('/api/finance/bills/installment-payment', reviewer.token, 'POST', {
    payment: { ...installment, amount: 50000, clientRequestId: randomUUID() },
  }), 200, 'Remaining payment recorded.');
  assert.equal(finalPayment.status, 'paid');
  const history = await json(await request('/api/finance/bills/installment-payment?billId=' + discountedBill.id, reviewer.token), 200, 'Payment history read.');
  assert.deepEqual(history.rows.map(row => row.amount), [25000, 50000]);
  await denied(await request('/api/finance/bills/installment-payment?billId=' + discountedBill.id, otherAdmin.token), 404, 'Foreign history rejected.');
  const afterInstallments = await json(await request('/api/finance/snapshot', owner.token), 200, 'Installments read back.');
  assert.equal(afterInstallments.bills.find(b => b.id === discountedBill.id)?.lastPaymentAmount, 50000);
  assert.equal(afterInstallments.ledger.filter(l => l.sourceId === discountedBill.id).reduce((sum, l) => sum + l.amount, 0), 75000);
  const afterStatement = buildFinanceStudentStatement(afterInstallments.bills, afterInstallments.ledger, subject,
    '2000-01-01', businessDate, businessDate, 'Asia/Jakarta');
  assert.equal(afterStatement.payments, 450000);
  assert.equal(afterStatement.closing, 0);
  const lock = { locked: true, clientRequestId: randomUUID() };
  await json(await request('/api/finance/lock', owner.token, 'POST', { lock }), 200, 'Finance locked.');
  await denied(await request('/api/finance/expenses', owner.token, 'POST', { expense: { ...expense, clientRequestId: randomUUID() } }), 423, 'Locked book rejected write.');
  await json(await request('/api/finance/lock', owner.token, 'POST', { lock: { locked: false, clientRequestId: randomUUID() } }), 200, 'Finance unlocked.');
  const otherSnapshot = await json(await request('/api/finance/snapshot', otherAdmin.token), 200, 'Other tenant read.');
  assert.equal(otherSnapshot.bills.length, 0);
  assert.equal(otherSnapshot.ledger.length, 0);
  console.log('VQE finance UAT passed: billing, expense approval, ledger, locking, replay and tenant isolation.');
} finally {
  server?.kill();
  await isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
}


