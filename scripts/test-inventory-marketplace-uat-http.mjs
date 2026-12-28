import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// Explicitly opt-in VQE-only test. Audit rows are retained in suspended synthetic tenants.
const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
assertSyntheticUatTarget(target, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
const tenants = [];
const profiles = [];
const authUsers = [];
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
  const tenant = await admin.from('tenants').insert({ id, slug: `inventory-uat-${suffix}`,
    name: 'UAT Inventaris Sintetis', status: 'active' });
  if (tenant.error) throw new Error('Synthetic tenant creation failed.');
  tenants.push(id);
  const email = `inventory-${suffix}@example.test`;
  const password = `Uat-${randomUUID()}-Aa1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
  const uid = created.data.user.id;
  authUsers.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: id, email,
    display_name: 'Admin UAT Inventaris', role: 'admin', status: 'active', module_permissions: {} });
  if (profile.error) throw new Error('Synthetic profile creation failed.');
  profiles.push(uid);
  const auth = createClient(url, anonKey, options);
  const login = await auth.auth.signInWithPassword({ email, password });
  if (login.error || !login.data.session) throw new Error('Synthetic login failed.');
  return { id, uid, token: login.data.session.access_token };
}

try {
  const owner = await makeTenant();
  const other = await makeTenant();
  const refs = [
    ['ga_inventory_category', 'Kategori Inventaris UAT'],
    ['ga_inventory_unit', 'Satuan Inventaris UAT'],
    ['marketplace_product_category', 'Kategori Marketplace UAT'],
  ].map(([domain, name]) => ({ id: randomUUID(), tenant_id: owner.id, domain,
    code: `UAT-${randomUUID().slice(0, 8)}`, name, description: 'Referensi sintetis untuk pengujian inventaris dan Marketplace.', status: 'active',
    created_by_user_id: owner.uid, updated_by_user_id: owner.uid }));
  const reference = await admin.from('tenant_reference_items').insert(refs);
  if (reference.error) {
    const code = String(reference.error.code || 'unknown').replace(/[^A-Za-z0-9_]/g, '');
    const constraint = String(reference.error.message || '').match(/constraint "([a-z0-9_]+)"/i)?.[1] || '';
    throw new Error(`Synthetic reference creation failed (${code} ${constraint}).`);
  }

  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: process.cwd(), windowsHide: true,
    stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development',
      SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_GA_ASSETS_RUNTIME_ENABLED: 'true', SUPABASE_MARKETPLACE_RUNTIME_ENABLED: 'true' } });
  const deadline = Date.now() + 60000;
  let ready = false;
  while (Date.now() < deadline && server.exitCode === null) {
    try {
      const response = await fetch(origin + '/api/ga/assets-snapshot');
      ready = response.status === 401;
      await response.body?.cancel();
      if (ready) break;
    } catch { /* Wait for the isolated local server. */ }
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
  async function denied(response, label, expectedStatus) {
    assert.ok(response.status >= 400 && response.status < 500, label);
    if (expectedStatus) assert.equal(response.status, expectedStatus, label);
    await response.body?.cancel();
  }

  const inventory = { action: 'create', clientRequestId: randomUUID(), categoryReferenceId: refs[0].id,
    unitReferenceId: refs[1].id, name: 'Inventaris UAT', initialQuantity: 10, minimumQuantity: 3,
    unitCost: 25000, location: 'Gudang UAT' };
  const createdInventory = await json(await request('/api/ga/inventory', owner.token, 'POST', inventory), 201, 'Inventory created.');
  const replayInventory = await json(await request('/api/ga/inventory', owner.token, 'POST', inventory), 201, 'Inventory replay.');
  assert.ok(createdInventory.id && replayInventory.id === createdInventory.id && replayInventory.replayed);
  await denied(await request('/api/ga/inventory', owner.token, 'POST', { ...inventory, name: 'Isi berbeda' }), 'Changed inventory request rejected.', 409);
  const adjustment = { itemId: createdInventory.id, delta: 5, reason: 'Penerimaan UAT', clientRequestId: randomUUID() };
  await json(await request('/api/ga/stock-adjustments', owner.token, 'POST', adjustment), 201, 'Inventory adjustment.');
  const replayAdjustment = await json(await request('/api/ga/stock-adjustments', owner.token, 'POST', adjustment), 201, 'Adjustment replay.');
  assert.equal(replayAdjustment.replayed, true);
  await denied(await request('/api/ga/stock-adjustments', owner.token, 'POST', { ...adjustment, delta: -99, clientRequestId: randomUUID() }), 'Negative stock rejected.');
  await denied(await request('/api/ga/stock-adjustments', other.token, 'POST', { ...adjustment, clientRequestId: randomUUID() }), 'Cross-tenant inventory rejected.');
  const inventoryView = await json(await request('/api/ga/assets-snapshot', owner.token), 200, 'Inventory snapshot.');
  const item = inventoryView.inventory.find((row) => row.id === createdInventory.id);
  assert.ok(item && item.quantity === 15 && item.category_reference_id === refs[0].id && item.unit_reference_id === refs[1].id);
  const otherInventory = await json(await request('/api/ga/assets-snapshot', other.token), 200, 'Other inventory snapshot.');
  assert.equal(otherInventory.inventory.length, 0, 'Inventory is tenant scoped.');

  const product = { action: 'create', clientRequestId: randomUUID(), name: 'Produk UAT',
    categoryReferenceId: refs[2].id, unitPrice: 12500, initialStock: 8, seller: 'Koperasi' };
  const createdProduct = await json(await request('/api/marketplace/products', owner.token, 'POST', product), 201, 'Product created.');
  const replayProduct = await json(await request('/api/marketplace/products', owner.token, 'POST', product), 201, 'Product replay.');
  assert.ok(createdProduct.id && replayProduct.id === createdProduct.id && replayProduct.replayed);
  await denied(await request('/api/marketplace/products', owner.token, 'POST', { ...product, unitPrice: 15000 }), 'Changed product request rejected.', 409);
  const order = { customerName: 'Pelanggan UAT', customerType: 'Parent',
    items: [{ productId: createdProduct.id, quantity: 2 }], clientRequestId: randomUUID() };
  await denied(await request('/api/marketplace/orders', other.token, 'POST', { ...order, clientRequestId: randomUUID() }), 'Cross-tenant order rejected.');
  const createdOrder = await json(await request('/api/marketplace/orders', owner.token, 'POST', order), 201, 'Order created.');
  const reserved = await json(await request('/api/marketplace/snapshot?view=inventory', owner.token), 200, 'Reserved inventory.');
  assert.equal(reserved.products.find((row) => row.id === createdProduct.id)?.stock, 6);
  assert.ok(reserved.movements.some((row) => row.product_id === createdProduct.id && row.quantity_delta === -2));
  const cancelled = await request(`/api/marketplace/orders/${createdOrder.id}/status`, owner.token, 'PATCH',
    { status: 'cancelled', clientRequestId: randomUUID() });
  assert.equal(cancelled.status, 200, 'Order cancelled.');
  await cancelled.body?.cancel();
  const restored = await json(await request('/api/marketplace/snapshot?view=inventory', owner.token), 200, 'Restored inventory.');
  assert.equal(restored.products.find((row) => row.id === createdProduct.id)?.stock, 8);
  assert.ok(restored.movements.some((row) => row.product_id === createdProduct.id && row.quantity_delta === 2));
  async function createDeliveredOrder(quantity, label) {
    const orderDraft = { customerName: `Pelanggan ${label}`, customerType: 'Parent',
      items: [{ productId: createdProduct.id, quantity }], clientRequestId: randomUUID() };
    const orderRecord = await json(await request('/api/marketplace/orders', owner.token, 'POST', orderDraft), 201, `${label} order created.`);
    for (const status of ['processing', 'ready_to_ship', 'delivered']) {
      const response = await request(`/api/marketplace/orders/${orderRecord.id}/status`, owner.token, 'PATCH',
        { status, clientRequestId: randomUUID() });
      assert.equal(response.status, 200, `${label} order transitioned to ${status}.`);
      await response.body?.cancel();
    }
    return orderRecord;
  }
  await createDeliveredOrder(2, 'Pesanan selesai A');
  await createDeliveredOrder(1, 'Pesanan selesai B');
  const orderSnapshot = await json(await request('/api/marketplace/snapshot?view=orders', owner.token), 200, 'Marketplace order snapshot.');
  const deliveredLines = orderSnapshot.orders.filter((row) => row.status === 'delivered').flatMap((row) => row.lines);
  assert.equal(deliveredLines.length, 2, 'Both delivered orders expose their saved line snapshots.');
  assert.ok(deliveredLines.every((row) => row.product_category_code_snapshot === refs[2].code
    && row.product_category_name_snapshot === refs[2].name), 'New order lines retain the selected tenant category snapshot.');
  const analytics = await json(await request('/api/marketplace/snapshot?view=analytics', owner.token), 200, 'Marketplace analytics snapshot.');
  assert.equal(analytics.analytics.completedOrders, 2, 'Only delivered orders contribute to completed order count.');
  assert.equal(analytics.analytics.completedOrderValue, 37500, 'Completed order value uses order totals from delivered orders.');
  assert.equal(analytics.analytics.averageCompletedOrderValue, 18750, 'Average order value is calculated from completed marketplace orders only.');
  assert.equal(analytics.analytics.dailyOrderDateComparison.current.orderCount, 2, 'The current tenant-local daily window includes both delivered runtime orders.');
  assert.equal(analytics.analytics.dailyOrderDateComparison.current.orderValue, 37500, 'The current daily window sums delivered runtime order values.');
  assert.equal(analytics.analytics.dailyOrderDateComparison.currentDaily.length, 7, 'The current comparison window includes seven tenant-local calendar dates.');
  assert.deepEqual(analytics.analytics.salesByCategory, [{ categoryCode: refs[2].code, categoryName: refs[2].name,
    units: 3, total: 37500, orderCount: 2 }], 'Category sales use purchase-time snapshots from delivered order items.');
  const legacyOrderId = randomUUID();
  const legacySourceId = randomUUID().replaceAll('-', '').repeat(2);
  const legacyFingerprint = randomUUID().replaceAll('-', '').repeat(2);
  const legacyProduct = await admin.from('marketplace_products').select('sku,name')
    .eq('tenant_id', owner.id).eq('id', createdProduct.id).single();
  assert.ok(!legacyProduct.error && legacyProduct.data, 'Marketplace product fixture is available for synthetic history.');
  const legacyOrder = await admin.from('marketplace_orders').insert({ id: legacyOrderId, tenant_id: owner.id,
    customer_name: 'Riwayat UAT', customer_type: 'Parent', status: 'delivered', item_count: 1,
    total_amount: 12500, source_system: 'legacy_firestore', source_record_id: legacySourceId,
    source_fingerprint: legacyFingerprint, legacy_date_known: true, client_request_id: randomUUID(),
    created_by: owner.uid, updated_by: owner.uid }).select('id').single();
  assert.ok(!legacyOrder.error && legacyOrder.data?.id === legacyOrderId, 'Synthetic imported order fixture is created.');
  const legacyLine = await admin.from('marketplace_order_items').insert({ tenant_id: owner.id,
    order_id: legacyOrderId, product_id: createdProduct.id, product_sku_snapshot: legacyProduct.data.sku,
    product_name_snapshot: legacyProduct.data.name, quantity: 1, unit_price: 12500, line_total: 12500 })
    .select('product_category_code_snapshot,product_category_name_snapshot').single();
  assert.ok(!legacyLine.error && legacyLine.data, 'Synthetic imported order item is created.');
  assert.equal(legacyLine.data.product_category_code_snapshot, null, 'Imported history does not receive a reconstructed category code.');
  assert.equal(legacyLine.data.product_category_name_snapshot, null, 'Imported history does not receive a reconstructed category label.');
  const afterLegacyAnalytics = await json(await request('/api/marketplace/snapshot?view=analytics', owner.token), 200, 'Marketplace analytics after imported history.');
  assert.equal(afterLegacyAnalytics.analytics.completedOrders, 3, 'Imported completed orders remain included in the count.');
  assert.equal(afterLegacyAnalytics.analytics.dailyOrderDateComparison.current.orderCount, 3, 'Known-date imported orders participate in the daily comparison.');
  assert.equal(afterLegacyAnalytics.analytics.dailyOrderDateComparison.current.orderValue, 50000, 'Known-date imported order values participate in the daily comparison.');
  assert.deepEqual(afterLegacyAnalytics.analytics.salesByCategory, analytics.analytics.salesByCategory,
    'Imported items without purchase-time category snapshots are not relabeled in category analytics.');
  const otherMarket = await json(await request('/api/marketplace/snapshot?view=analytics', other.token), 200, 'Other marketplace analytics snapshot.');
  assert.equal(otherMarket.analytics.completedOrders, 0, 'Analytics are tenant scoped.');
  assert.equal(otherMarket.analytics.averageCompletedOrderValue, null, 'No average is invented for a tenant without completed orders.');
  assert.deepEqual(otherMarket.analytics.salesByCategory, [], 'Category analytics are tenant scoped.');
  assert.equal(otherMarket.products.length, 0, 'Products are tenant scoped.');
  console.log('VQE inventory and Marketplace UAT passed: relations, replay, conflict, stock, category snapshots, analytics and tenant isolation.');
} finally {
  server?.kill();
  try {
    await isolateSyntheticTenantFixture(admin, { tenantIds: tenants, userIds: profiles });
  } finally {
    for (const uid of authUsers.filter((id) => !profiles.includes(id))) {
      const result = await admin.auth.admin.updateUserById(uid, { ban_duration: '876600h' });
      if (result.error) throw new Error('Synthetic Auth isolation failed.');
    }
  }
}
