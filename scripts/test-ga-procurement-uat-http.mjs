import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assertSyntheticUatTarget(target, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
const tenants = [], profiles = [], users = [];
let server;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function tenant() {
  const id = randomUUID();
  const result = await admin.from('tenants').insert({ id, slug: `procurement-${id.slice(0, 12)}`, name: 'UAT Pengadaan Sintetis', status: 'active' });
  assert.ok(!result.error, 'Synthetic tenant creation failed.');
  tenants.push(id);
  return id;
}
async function actor(tenantId, permissions = {}) {
  const email = `procurement-${randomUUID()}@example.test`, password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ok(!created.error && created.data.user, 'Synthetic account creation failed.');
  const uid = created.data.user.id; users.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenantId, email,
    display_name: 'Admin Pengadaan UAT', role: 'admin', status: 'active', module_permissions: permissions });
  assert.ok(!profile.error, 'Synthetic profile creation failed.'); profiles.push(uid);
  const client = createClient(url, anonKey, options);
  const login = await client.auth.signInWithPassword({ email, password });
  assert.ok(!login.error && login.data.session, 'Synthetic login failed.');
  return { uid, token: login.data.session.access_token };
}
async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}

try {
  const id = await tenant(), otherId = await tenant();
  const requester = await actor(id), reviewer = await actor(id), restricted = await actor(id, { 'ga.tab.procurement': false });
  const outsider = await actor(otherId);
  const port = await availablePort(), origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: process.cwd(), windowsHide: true, stdio: 'ignore', env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development', SUPABASE_URL: url,
    SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_GA_ASSETS_RUNTIME_ENABLED: 'true',
    SUPABASE_ACCOUNTING_RUNTIME_ENABLED: 'true', SUPABASE_FINANCE_RUNTIME_ENABLED: 'true', SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED: 'true',
  } });
  let ready = false;
  for (const deadline = Date.now() + 60000; Date.now() < deadline && server.exitCode === null;) {
    try { const response = await fetch(origin + '/api/ga/procurement'); ready = response.status === 401; await response.body?.cancel(); } catch { /* Starting. */ }
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, 'Isolated server did not start.');
  async function call(route, who, body, status = 200) {
    const response = await fetch(origin + route, { method: body ? 'POST' : 'GET', redirect: 'error', headers: {
      Authorization: `Bearer ${who.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal(response.status, status, `${route} expected ${status}.`);
    return response.json();
  }
  const mutation = (who, payload, requestId = randomUUID(), status = 200) => call('/api/ga/procurement', who, { requestId, payload }, status);
  const entity = await call('/api/erp/accounting/mutations', requester, { requestId: randomUUID(), payload: { action: 'create_entity', code: 'UAT', name: 'Badan UAT' } });
  const supplier = await call('/api/ga/procurement/suppliers', reviewer, { requestId: randomUUID(), entityId: entity.id, code: 'SUP', name: 'Pemasok UAT' });
  const refs = await admin.from('tenant_reference_items').select('id,domain,code').eq('tenant_id', id)
    .in('domain', ['ga_inventory_category', 'ga_inventory_unit']).in('code', ['ATK', 'PCS']);
  assert.ok(!refs.error, 'Synthetic reference lookup failed.');
  const category = refs.data.find(row => row.domain === 'ga_inventory_category' && row.code === 'ATK');
  const unit = refs.data.find(row => row.domain === 'ga_inventory_unit' && row.code === 'PCS');
  assert.ok(category && unit, 'Default inventory references missing.');
  const inventory = await call('/api/ga/inventory', requester, { action: 'create', clientRequestId: randomUUID(),
    categoryReferenceId: category.id, unitReferenceId: unit.id, name: 'Buku UAT', initialQuantity: 10, minimumQuantity: 1, unitCost: 100, location: 'Gudang UAT' }, 201);
  const payload = { action: 'create', entityId: entity.id, title: 'Buku UAT', lines: [{ inventoryId: inventory.id, description: 'Buku UAT', quantity: 5 }] };
  const key = randomUUID(), purchase = await mutation(requester, payload, key);
  assert.equal((await mutation(requester, payload, key)).alreadyApplied, true);
  await mutation(requester, { ...payload, title: 'Berbeda' }, key, 409);
  await call('/api/ga/procurement', restricted, undefined, 403);
  assert.equal((await call('/api/ga/procurement', outsider)).purchases.length, 0);
  const snapshot = await call('/api/ga/procurement', reviewer);
  const line = snapshot.purchases.find(p => p.id === purchase.id).lines[0];
  const approve = { action: 'approve', purchaseId: purchase.id, supplierId: supplier.id, lines: [{ id: line.id, unitPrice: '100' }] };
  await mutation(requester, approve, randomUUID(), 409);
  await mutation(outsider, approve, randomUUID(), 404);
  await mutation(reviewer, approve);
  await mutation(reviewer, { action: 'issue', purchaseId: purchase.id });
  const receipt = { action: 'receive', purchaseId: purchase.id, lines: [{ id: line.id, quantity: 3 }] }, receiptKey = randomUUID();
  await mutation(reviewer, receipt, receiptKey);
  assert.equal((await mutation(reviewer, receipt, receiptKey)).alreadyApplied, true);
  await mutation(reviewer, receipt, randomUUID(), 409);
  await mutation(reviewer, { ...receipt, lines: [{ id: line.id, quantity: 2 }] });
  const final = await call('/api/ga/procurement', reviewer);
  assert.equal(final.purchases.find(p => p.id === purchase.id).status, 'received');
  const stock = await call('/api/ga/assets-snapshot', reviewer);
  assert.equal(Number(stock.inventory.find(i => i.id === inventory.id).quantity), 15);
  const liability = (await call('/api/erp/accounting/mutations', reviewer, { requestId: randomUUID(), payload: {
    action: 'create_account', entityId: entity.id, code: '2101', name: 'Utang uji', kind: 'liability', normalSide: 'credit', postingAllowed: true,
  } })).id;
  const expense = (await call('/api/erp/accounting/mutations', reviewer, { requestId: randomUUID(), payload: {
    action: 'create_account', entityId: entity.id, code: '5101', name: 'Beban uji', kind: 'expense', normalSide: 'debit', postingAllowed: true,
  } })).id;
  await call('/api/erp/accounting/mutations', reviewer, { requestId: randomUUID(), payload: {
    action: 'create_period', entityId: entity.id, name: 'Periode UAT 2027', startsOn: '2027-01-01', endsOn: '2027-12-31',
  } });
  const purchaseOrder = await admin.from('ga_purchase_orders').select('id,number').eq('tenant_id', id).eq('request_id', purchase.id).single();
  assert.ok(!purchaseOrder.error && purchaseOrder.data, 'Issued procurement order is missing from the synthetic request.');
  const orderCatalog = await call('/api/erp/accounting/payables/procurement-orders?entity=' + entity.id, reviewer);
  const order = orderCatalog.orders.find(row => row.id === purchaseOrder.data.id);
  assert.ok(order, 'Received procurement order is missing from accounting context.');
  assert.equal(order.supplier_id, supplier.id);
  assert.equal(order.number, purchaseOrder.data.number);
  assert.equal(order.received_value, '500.00');
  const invoice = await call('/api/erp/accounting/payable-mutations', reviewer, { requestId: randomUUID(), payload: {
    action: 'create_invoice', entityId: entity.id, supplierId: supplier.id, purchaseOrderId: purchaseOrder.data.id,
    reference: 'INV-UAT', date: '2027-01-03', dueDate: '2027-01-20', amount: '500',
    debitAccountId: expense, liabilityAccountId: liability,
  } });
  const payables = await call('/api/erp/accounting/payables?' + new URLSearchParams({ entity: entity.id, cutoff: '2027-02-01', offset: '0' }), reviewer);
  const linked = payables.payables.find(row => row.id === invoice.id);
  assert.equal(linked.purchase_order_number, order.number);
  assert.equal(linked.status, 'draft', 'Procurement invoice must stay a draft until accounting review.');
  console.log('Pengadaan HTTP UAT passed: permissions, isolation, approval, replay, stock and accounting draft link.');
} finally {
  server?.kill();
  try { await isolateSyntheticTenantFixture(admin, { tenantIds: tenants, userIds: profiles }); }
  finally { for (const uid of users.filter(id => !profiles.includes(id))) {
    const result = await admin.auth.admin.updateUserById(uid, { ban_duration: '876600h' });
    if (result.error) throw new Error('Synthetic account isolation failed.');
  } }
}
