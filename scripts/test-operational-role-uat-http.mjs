import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Each account has one module and a small set of read permissions. No write
// permissions are granted. Requests are restricted to an isolated test tenant.
const scenarios = [
  {
    module: 'cooperative', path: '/api/cooperative/snapshot',
    permissions: ['cooperative.tab.pos', 'cooperative.field.product-prices',
      'cooperative.field.wallet-identifiers', 'cooperative.field.wallet-balances'],
    hidden: ['suppliers', 'sales', 'walletLedger', 'parentMonitoring'],
    deniedWrite: '/api/cooperative/products', body: { action: 'create' },
  },
  {
    module: 'laundry', path: '/api/laundry/snapshot',
    permissions: ['laundry.tab.orders', 'laundry.field.student-directory',
      'laundry.field.student-identifiers', 'laundry.field.order-details'],
    hidden: ['quotas'], deniedWrite: '/api/laundry/orders', body: {},
  },
  {
    module: 'donation', path: '/api/donation/snapshot',
    permissions: ['donation.tab.transactions', 'donation.field.donation-amounts',
      'donation.field.receipt-identifiers'],
    hidden: ['campaigns', 'donors', 'waqfAssets'], deniedWrite: '/api/donation/campaigns', body: {},
  },
  {
    module: 'hris', path: '/api/hris/snapshot',
    permissions: ['hris.tab.employees', 'hris.tab.attendance',
      'hris.field.employee-directory', 'hris.field.attendance-records'],
    hidden: ['leaveRequests', 'jobTitleOptions'], deniedWrite: '/api/hris/attendance', body: {},
  },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const safeCode = (error) => {
  const code = String(error?.code || error?.name || 'unknown').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);
  const constraint = String(error?.message || '').match(/constraint "([a-z0-9_]+)"/i)?.[1];
  return constraint ? code + ', ' + constraint : code;
};
async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

function jakartaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return values.year + '-' + values.month + '-' + values.day;
}

async function verifyEmployeeAttendance(admin, tenantId, user, origin) {
  const unitId = randomUUID();
  const titleId = randomUUID();
  const ownEmployeeId = randomUUID();
  const otherEmployeeId = randomUUID();
  const unit = await admin.from('organization_units').insert({
    id: unitId, tenant_id: tenantId, code: 'UAT-UNIT', name: 'Unit Uji Pegawai',
    unit_type: 'lainnya', status: 'active', created_by_user_id: user.uid, updated_by_user_id: user.uid,
  });
  if (unit.error) throw new Error('Synthetic HRIS unit failed (' + safeCode(unit.error) + ').');
  const title = await admin.from('tenant_reference_items').insert({
    id: titleId, tenant_id: tenantId, domain: 'hris_job_title', code: 'UAT-STAFF',
    name: 'Petugas Uji', description: 'Referensi jabatan untuk pengujian presensi sintetis.',
    status: 'active', organization_unit_id: unitId,
    created_by_user_id: user.uid, updated_by_user_id: user.uid,
  });
  if (title.error) throw new Error('Synthetic HRIS title failed (' + safeCode(title.error) + ').');
  const employees = await admin.from('hris_employees').insert(
    [[ownEmployeeId, 'UAT-OWN', user.uid], [otherEmployeeId, 'UAT-OTHER', null]].map(([id, number, linked]) => ({
      id, tenant_id: tenantId, employee_number: number, full_name: 'Pegawai Uji ' + number,
      job_title: 'Petugas Uji', job_title_reference_id: titleId, department: 'Unit Uji Pegawai',
      organization_unit_id: unitId, employment_status: 'active', linked_user_id: linked,
      created_by_user_id: user.uid, updated_by_user_id: user.uid,
    })),
  );
  if (employees.error) throw new Error('Synthetic HRIS employees failed (' + safeCode(employees.error) + ').');
  const granted = { ...user.modulePermissions, 'hris.action.record-attendance': true };
  const update = await admin.from('profiles').update({ module_permissions: granted })
    .eq('tenant_id', tenantId).eq('user_id', user.uid);
  if (update.error) throw new Error('Synthetic HRIS permission update failed (' + safeCode(update.error) + ').');
  const headers = { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' };
  const input = {
    employeeId: ownEmployeeId, workDate: jakartaDate(), status: 'present',
    clientRequestId: randomUUID(), checkInAt: jakartaDate() + 'T08:00:00+07:00',
  };
  const post = (body) => fetch(origin + '/api/hris/attendance', {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
  });
  try {
    const first = await post(input);
    assert.equal(first.status, 200, 'HRIS self attendance saved');
    const saved = await first.json();
    assert.ok(saved.id && saved.replayed === false, 'HRIS self attendance created');
    const retry = await post(input);
    assert.equal(retry.status, 200, 'HRIS attendance retry');
    const replay = await retry.json();
    assert.ok(replay.id === saved.id && replay.replayed === true, 'HRIS attendance idempotency');
    const denied = await post({ ...input, employeeId: otherEmployeeId, clientRequestId: randomUUID() });
    assert.equal(denied.status, 403, 'HRIS other employee denied');
    await denied.body?.cancel();
    const read = await fetch(origin + '/api/hris/snapshot', { headers, redirect: 'error' });
    assert.equal(read.status, 200, 'HRIS self snapshot');
    const snapshot = await read.json();
    assert.ok(snapshot.employees.length === 1 && snapshot.employees[0].id === ownEmployeeId, 'HRIS employee scope');
    assert.ok(snapshot.attendance.some((row) => row.id === saved.id && row.employeeId === ownEmployeeId)
      && snapshot.attendance.every((row) => row.employeeId === ownEmployeeId), 'HRIS attendance readback scope');
    const stored = await admin.from('hris_attendance').select('id,employee_id,recorded_by_user_id')
      .eq('tenant_id', tenantId).eq('id', saved.id).single();
    assert.ok(!stored.error && stored.data?.employee_id === ownEmployeeId
      && stored.data?.recorded_by_user_id === user.uid, 'HRIS persisted actor and employee');
  } finally {
    const restored = await admin.from('profiles').update({ module_permissions: user.modulePermissions })
      .eq('tenant_id', tenantId).eq('user_id', user.uid);
    if (restored.error) throw new Error('Synthetic HRIS permission restoration failed.');
  }
  const revoked = await post({ ...input, clientRequestId: randomUUID() });
  assert.equal(revoked.status, 403, 'HRIS restored permission denies writes');
  await revoked.body?.cancel();
}

async function verifyDonationTransaction(admin, tenantId, user, origin) {
  const grant = { ...user.modulePermissions, 'donation.action.record-transactions': true };
  const updated = await admin.from('profiles').update({ module_permissions: grant })
    .eq('tenant_id', tenantId).eq('user_id', user.uid);
  if (updated.error) throw new Error('Synthetic donation permission update failed (' + safeCode(updated.error) + ').');
  const headers = { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' };
  const input = {
    clientRequestId: randomUUID(), donorName: 'Donatur anonim', amount: 12000,
    fundType: 'infaq', paymentMethod: 'cash',
  };
  const post = (body) => fetch(origin + '/api/donation/transactions', {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
  });
  try {
    const first = await post(input);
    assert.equal(first.status, 201, 'Donation transaction saved');
    const saved = await first.json();
    assert.ok(saved.id && saved.receiptNumber && saved.replayed === false, 'Donation transaction created');
    const retry = await post(input);
    assert.equal(retry.status, 201, 'Donation retry');
    const replay = await retry.json();
    assert.ok(replay.id === saved.id && replay.replayed === true, 'Donation idempotency');
    const conflict = await post({ ...input, amount: 13000 });
    assert.equal(conflict.status, 409, 'Donation changed retry rejected');
    await conflict.body?.cancel();
    const identity = await post({ ...input, clientRequestId: randomUUID(), donorName: 'Identitas Uji' });
    assert.equal(identity.status, 403, 'Donation identity without permission denied');
    await identity.body?.cancel();
    const read = await fetch(origin + '/api/donation/snapshot', { headers, redirect: 'error' });
    assert.equal(read.status, 200, 'Donation readback');
    const snapshot = await read.json();
    assert.ok(snapshot.donations.some((row) => row.id === saved.id && row.amount === 12000), 'Donation persisted');
    assert.ok(snapshot.donations.every((row) => row.donorName === 'Identitas dibatasi'), 'Donation identity redacted');
    const stored = await admin.from('donations').select('id,amount,created_by')
      .eq('tenant_id', tenantId).eq('id', saved.id).single();
    assert.ok(!stored.error && stored.data?.created_by === user.uid && Number(stored.data?.amount) === 12000,
      'Donation persisted actor and amount');
  } finally {
    const restored = await admin.from('profiles').update({ module_permissions: user.modulePermissions })
      .eq('tenant_id', tenantId).eq('user_id', user.uid);
    if (restored.error) throw new Error('Synthetic donation permission restoration failed.');
  }
  const revoked = await post({ ...input, clientRequestId: randomUUID() });
  assert.equal(revoked.status, 403, 'Donation restored permission denies writes');
  await revoked.body?.cancel();
}

async function createSyntheticStudent(admin, tenantId, actorId) {
  const suffix = randomUUID().slice(0, 12);
  const gradeId = randomUUID();
  const candidateId = randomUUID();
  const studentId = randomUUID();
  const classId = 'KLS-' + suffix;
  const buildingId = 'GDR-' + suffix;
  const roomId = 'KMR-' + suffix;
  const grade = await admin.from('tenant_reference_items').insert({
    id: gradeId, tenant_id: tenantId, domain: 'academic_grade_level', code: 'UAT-GRADE',
    name: 'VII', description: 'Jenjang untuk pengujian Laundry dan Koperasi.',
    nis_grade_code: '07', status: 'active', created_by_user_id: actorId, updated_by_user_id: actorId,
  });
  if (grade.error) throw new Error('Synthetic grade failed (' + safeCode(grade.error) + ').');
  const structure = await admin.from('master_data_records').insert([
    { tenant_id: tenantId, category: 'Kelas', id: classId, name: 'Kelas Uji ' + suffix,
      grade: 'VII', grade_level_reference_id: gradeId, occupied: 0, status: 'Active' },
    { tenant_id: tenantId, category: 'Gedung', id: buildingId, name: 'Gedung Uji ' + suffix,
      occupied: 0, status: 'Active' },
    { tenant_id: tenantId, category: 'Kamar', id: roomId, name: 'Kamar Uji ' + suffix,
      parent_id: buildingId, capacity: 4, occupied: 0, gender_code: 'L', status: 'Active' },
  ]);
  if (structure.error) throw new Error('Synthetic student structure failed (' + safeCode(structure.error) + ').');
  const opaque = (length) => String.fromCharCode(92) + 'x' + randomBytes(length).toString('hex');
  const candidate = await admin.from('candidates').insert({
    id: candidateId, tenant_id: tenantId, registration_id: 'UAT-' + suffix,
    name: 'Calon Santri Uji ' + suffix, grade: 'VII', grade_level_reference_id: gradeId,
    nik_ciphertext: opaque(44), nik_fingerprint: opaque(32),
  });
  if (candidate.error) throw new Error('Synthetic candidate failed (' + safeCode(candidate.error) + ').');
  const student = await admin.from('students').insert({
    id: studentId, tenant_id: tenantId, source_candidate_id: candidateId,
    nis: String(randomInt(9000000000, 10000000000)), name: 'Santri Uji ' + suffix,
    gender: 'L', grade: 'VII', grade_level_reference_id: gradeId,
    nik_ciphertext: opaque(44), nik_fingerprint: opaque(32),
    class_id: classId, room_id: roomId, building_id: buildingId, status: 'Active',
  });
  if (student.error) throw new Error('Synthetic student failed (' + safeCode(student.error) + ').');
  return studentId;
}

async function verifyLaundryOrder(admin, tenantId, user, origin, studentId) {
  const grant = { ...user.modulePermissions, 'laundry.action.create-order': true, 'laundry.action.transition-order': true };
  const updated = await admin.from('profiles').update({ module_permissions: grant })
    .eq('tenant_id', tenantId).eq('user_id', user.uid);
  if (updated.error) throw new Error('Synthetic laundry permission update failed (' + safeCode(updated.error) + ').');
  const headers = { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' };
  const post = (path, body) => fetch(origin + path, {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
  });
  const input = { studentId, weightKg: 2.5, pieces: 5, clientRequestId: randomUUID() };
  let orderId;
  try {
    const first = await post('/api/laundry/orders', input);
    assert.equal(first.status, 201, 'Laundry order saved');
    const saved = await first.json();
    orderId = saved.id;
    assert.ok(orderId && saved.orderNumber && saved.replayed === false, 'Laundry order created');
    const retry = await post('/api/laundry/orders', input);
    assert.equal(retry.status, 200, 'Laundry order retry');
    const replay = await retry.json();
    assert.ok(replay.id === orderId && replay.replayed === true, 'Laundry order idempotency');
    const conflict = await post('/api/laundry/orders', { ...input, weightKg: 3 });
    assert.equal(conflict.status, 409, 'Laundry changed retry rejected');
    await conflict.body?.cancel();
    const transitionPath = '/api/laundry/orders/' + orderId + '/status';
    const washing = { status: 'washing', clientRequestId: randomUUID() };
    const transition = await post(transitionPath, washing);
    assert.equal(transition.status, 200, 'Laundry transition saved');
    assert.equal((await transition.json()).replayed, false, 'Laundry first transition is new');
    const transitionRetry = await post(transitionPath, washing);
    assert.equal(transitionRetry.status, 200, 'Laundry transition retry');
    assert.equal((await transitionRetry.json()).replayed, true, 'Laundry transition replayed');
    const activeRead = await fetch(origin + '/api/laundry/snapshot', { headers, redirect: 'error' });
    assert.equal(activeRead.status, 200, 'Laundry active order readback');
    assert.ok((await activeRead.json()).orders.some(row => row.id === orderId && row.status === 'washing'),
      'Laundry active order is visible');
    const changedRetry = await post(transitionPath, { ...washing, status: 'ready' });
    assert.equal(changedRetry.status, 409, 'Laundry changed transition retry rejected');
    await changedRetry.body?.cancel();
    const invalid = await post('/api/laundry/orders/' + orderId + '/status', {
      status: 'collected', clientRequestId: randomUUID(),
    });
    assert.equal(invalid.status, 409, 'Laundry invalid transition rejected');
    await invalid.body?.cancel();
    const cancel = await post(transitionPath, { status: 'cancelled', clientRequestId: randomUUID() });
    assert.equal(cancel.status, 403, 'Laundry staff cannot cancel orders');
    await cancel.body?.cancel();
    const settings = await post('/api/laundry/settings', {
      monthlyQuotaKg: 10, excessRatePerKg: 12000, clientRequestId: randomUUID(),
    });
    assert.equal(settings.status, 403, 'Laundry staff cannot change settings');
    await settings.body?.cancel();
    for (const status of ['ready', 'collected']) {
      const next = await post(transitionPath, { status, clientRequestId: randomUUID() });
      assert.equal(next.status, 200, 'Laundry transition to ' + status);
      assert.equal((await next.json()).status, status, 'Laundry transition result ' + status);
    }
    const terminal = await post(transitionPath, { status: 'washing', clientRequestId: randomUUID() });
    assert.equal(terminal.status, 409, 'Laundry completed order cannot return to washing');
    await terminal.body?.cancel();
    const read = await fetch(origin + '/api/laundry/snapshot', { headers, redirect: 'error' });
    assert.equal(read.status, 200, 'Laundry readback');
    const snapshot = await read.json();
    assert.ok(snapshot.orders.every((row) => row.id !== orderId), 'Laundry history remains hidden without permission');
    const stored = await admin.from('laundry_orders').select('id,student_id,status,created_by,collected_at')
      .eq('tenant_id', tenantId).eq('id', orderId).single();
    assert.ok(!stored.error && stored.data?.student_id === studentId && stored.data?.created_by === user.uid
      && stored.data?.status === 'collected' && Boolean(stored.data?.collected_at), 'Laundry persisted actor and student');
    const events = await admin.from('laundry_events').select('event_type,details')
      .eq('tenant_id', tenantId).eq('order_id', orderId);
    assert.ok(!events.error && events.data?.length === 4 &&
      events.data.filter(event => event.event_type === 'status_changed').length === 3,
    'Laundry audit events recorded once per transition');
  } finally {
    const restored = await admin.from('profiles').update({ module_permissions: user.modulePermissions })
      .eq('tenant_id', tenantId).eq('user_id', user.uid);
    if (restored.error) throw new Error('Synthetic laundry permission restoration failed.');
  }
  const revoked = await post('/api/laundry/orders', { ...input, clientRequestId: randomUUID() });
  assert.equal(revoked.status, 403, 'Laundry restored permission denies writes');
  await revoked.body?.cancel();
}

async function verifyCooperativeSale(admin, tenantId, user, origin, studentId) {
  const categoryId = randomUUID();
  const productId = randomUUID();
  let walletId = randomUUID();
  const category = await admin.from('tenant_reference_items').insert({
    id: categoryId, tenant_id: tenantId, domain: 'cooperative_product_category', code: 'UAT-PRODUCT',
    name: 'Makanan Uji', description: 'Kategori produk untuk pengujian penjualan sintetis.',
    status: 'active', created_by_user_id: user.uid, updated_by_user_id: user.uid,
  });
  if (category.error) throw new Error('Synthetic product category failed (' + safeCode(category.error) + ').');
  const product = await admin.from('cooperative_products').insert({
    id: productId, tenant_id: tenantId, sku: 'UAT-PRODUCT', name: 'Produk Uji',
    category: 'Makanan Uji', category_reference_id: categoryId, stock_quantity: 10,
    cost_price: 2000, unit_price: 5000, client_request_id: randomUUID(),
    created_by: user.uid, updated_by: user.uid,
  });
  if (product.error) throw new Error('Synthetic product failed (' + safeCode(product.error) + ').');
  const existingWallet = await admin.from('cooperative_wallets').select('id')
    .eq('tenant_id', tenantId).eq('student_id', studentId).maybeSingle();
  if (existingWallet.error) throw new Error('Synthetic wallet lookup failed (' + safeCode(existingWallet.error) + ').');
  if (existingWallet.data) walletId = existingWallet.data.id;
  const wallet = existingWallet.data
    ? await admin.from('cooperative_wallets').update({ balance: 50000, daily_limit: 40000, status: 'active', updated_by: user.uid })
      .eq('tenant_id', tenantId).eq('id', walletId)
    : await admin.from('cooperative_wallets').insert({
      id: walletId, tenant_id: tenantId, student_id: studentId, balance: 50000,
      daily_limit: 40000, status: 'active', updated_by: user.uid,
    });
  if (wallet.error) throw new Error('Synthetic wallet failed (' + safeCode(wallet.error) + ').');
  const grant = { ...user.modulePermissions, 'cooperative.action.process-sale': true };
  const updated = await admin.from('profiles').update({ module_permissions: grant })
    .eq('tenant_id', tenantId).eq('user_id', user.uid);
  if (updated.error) throw new Error('Synthetic cooperative permission update failed (' + safeCode(updated.error) + ').');
  const headers = { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' };
  const post = (body) => fetch(origin + '/api/cooperative/sales', {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
  });
  const input = { walletId, items: [{ productId, quantity: 2 }], clientRequestId: randomUUID() };
  try {
    const first = await post(input);
    assert.equal(first.status, 201, 'Cooperative sale saved');
    const saved = await first.json();
    assert.ok(saved.id && Number(saved.totalAmount) === 10000 && saved.replayed === false, 'Cooperative sale created');
    const retry = await post(input);
    assert.equal(retry.status, 201, 'Cooperative sale retry');
    const replay = await retry.json();
    assert.ok(replay.id === saved.id && replay.replayed === true, 'Cooperative sale idempotency');
    const conflict = await post({ ...input, items: [{ productId, quantity: 3 }] });
    assert.equal(conflict.status, 409, 'Cooperative changed retry rejected');
    await conflict.body?.cancel();
    const [stock, balance, ledger] = await Promise.all([
      admin.from('cooperative_products').select('stock_quantity').eq('tenant_id', tenantId).eq('id', productId).single(),
      admin.from('cooperative_wallets').select('balance').eq('tenant_id', tenantId).eq('id', walletId).single(),
      admin.from('finance_ledger').select('source_id,amount,actor_user_id')
        .eq('tenant_id', tenantId).eq('source_type', 'cooperative_sale').eq('source_id', saved.id).single(),
    ]);
    assert.ok(!stock.error && stock.data?.stock_quantity === 8, 'Cooperative stock updated once');
    assert.ok(!balance.error && Number(balance.data?.balance) === 40000, 'Cooperative wallet debited once');
    assert.ok(!ledger.error && Number(ledger.data?.amount) === 10000 && ledger.data?.actor_user_id === user.uid,
      'Cooperative finance ledger posted once');
    const read = await fetch(origin + '/api/cooperative/snapshot', { headers, redirect: 'error' });
    assert.equal(read.status, 200, 'Cooperative readback');
    const snapshot = await read.json();
    assert.ok(snapshot.products.some((row) => row.id === productId && row.stock === 8 && row.costPrice === null),
      'Cooperative product readback and cost redaction');
  } finally {
    const restored = await admin.from('profiles').update({ module_permissions: user.modulePermissions })
      .eq('tenant_id', tenantId).eq('user_id', user.uid);
    if (restored.error) throw new Error('Synthetic cooperative permission restoration failed.');
  }
  const revoked = await post({ ...input, clientRequestId: randomUUID() });
  assert.equal(revoked.status, 403, 'Cooperative restored permission denies writes');
  await revoked.body?.cancel();
}

async function main() {
  const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
  if (target !== 'staging') throw new Error('This UAT requires the explicitly enabled VQE staging target.');
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, options);
  const tenantId = randomUUID();
  const userIds = [];
  const users = [];
  let tenantCreated = false;
  let server;
  let failure;
  try {
    const suffix = tenantId.slice(0, 12);
    const tenant = await admin.from('tenants').insert({
      id: tenantId, slug: 'role-uat-' + suffix, name: 'UAT peran sintetis ' + suffix, status: 'active',
    });
    if (tenant.error) {
      const category = /invalid api key|jwt|unauthorized/i.test(String(tenant.error.message)) ? 'credential'
        : /permission|denied|privilege/i.test(String(tenant.error.message)) ? 'permission' : 'other';
      throw new Error('Synthetic tenant creation failed (' + safeCode(tenant.error) + ', HTTP ' + tenant.status + ', ' + category + ').');
    }
    tenantCreated = true;

    for (const scenario of scenarios) {
      const email = 'role-uat-' + scenario.module + '-' + suffix + '@example.test';
      const password = 'Role-Uat-' + randomUUID() + '-Aa1!';
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed: ' + scenario.module + ' (' + safeCode(created.error) + ').');
      const uid = created.data.user.id;
      const modulePermissions = Object.fromEntries(
        [scenario.module, ...scenario.permissions].map((permission) => [permission, true]),
      );
      const profile = await admin.from('profiles').insert({
        user_id: uid, tenant_id: tenantId, email, display_name: 'UAT ' + scenario.module,
        role: 'pegawai', status: 'active', module_permissions: modulePermissions,
      });
      if (profile.error) {
        const banned = await admin.auth.admin.updateUserById(uid, { ban_duration: '876600h' });
        if (banned.error) throw new Error('Synthetic Auth isolation failed.');
        throw new Error('Synthetic profile creation failed: ' + scenario.module + ' (' + safeCode(profile.error) + ').');
      }
      userIds.push(uid);
      const auth = createClient(url, anonKey, options);
      const session = await auth.auth.signInWithPassword({ email, password });
      if (session.error || !session.data.session?.access_token) throw new Error('Synthetic sign-in failed: ' + scenario.module);
      users.push({ scenario, uid, modulePermissions, token: session.data.session.access_token });
    }

    const port = await availablePort();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.cwd(),
      env: {
        ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_COOPERATIVE_RUNTIME_ENABLED: 'true', SUPABASE_LAUNDRY_RUNTIME_ENABLED: 'true',
        SUPABASE_DONATION_RUNTIME_ENABLED: 'true', SUPABASE_HRIS_RUNTIME_ENABLED: 'true',
      },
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

    let passed = 0;
    for (const { scenario, token } of users) {
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
      const read = await fetch(origin + scenario.path, { headers, redirect: 'error' });
      assert.equal(read.status, 200, scenario.module + ' permitted snapshot');
      const snapshot = await read.json();
      for (const field of scenario.hidden) {
        assert.deepEqual(snapshot[field], [], scenario.module + ' hidden ' + field);
      }
      passed++;
      for (const other of scenarios.filter((item) => item !== scenario)) {
        const denied = await fetch(origin + other.path, { headers, redirect: 'error' });
        assert.equal(denied.status, 403, scenario.module + ' cannot read ' + other.module);
        await denied.body?.cancel();
        passed++;
      }
      const denied = await fetch(origin + scenario.deniedWrite, {
        method: 'POST', headers, body: JSON.stringify(scenario.body), redirect: 'error',
      });
      assert.equal(denied.status, 403, scenario.module + ' cannot write without action permission');
      await denied.body?.cancel();
      passed++;
    }
    await verifyEmployeeAttendance(admin, tenantId, users.find((user) => user.scenario.module === 'hris'), origin);
    await verifyDonationTransaction(admin, tenantId, users.find((user) => user.scenario.module === 'donation'), origin);
    const laundryUser = users.find((user) => user.scenario.module === 'laundry');
    const studentId = await createSyntheticStudent(admin, tenantId, laundryUser.uid);
    await verifyLaundryOrder(admin, tenantId, laundryUser, origin, studentId);
    await verifyCooperativeSale(admin, tenantId, users.find((user) => user.scenario.module === 'cooperative'), origin, studentId);
    console.log('Operational role UAT passed: ' + passed + ' API checks across four synthetic accounts, plus HRIS, donation, laundry and cooperative transactions.');
  } catch (error) {
    failure = error;
  } finally {
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => server.once('exit', resolve)), sleep(3000)]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
    if (tenantCreated || userIds.length) {
      try {
        await isolateSyntheticTenantFixture(admin, { tenantIds: tenantCreated ? [tenantId] : [], userIds });
        console.log('Synthetic tenant and accounts isolated.');
      } catch (error) {
        failure ||= error;
      }
    }
  }
  if (failure) throw failure;
}

main().catch((error) => {
  const message = String(error?.message || 'unknown failure')
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .slice(0, 240);
  console.error('Operational role UAT failed: ' + message);
  process.exitCode = 1;
});
