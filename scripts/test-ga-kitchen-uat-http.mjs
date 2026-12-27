import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({
  allowStagingWrites: process.env.ERP4_ALLOW_STAGING_MUTATIONS === 'true',
});
assertSyntheticUatTarget(target, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
const tenants = [], users = [], profiles = [];
let server;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const safeFailureCode = error => {
  const code = typeof error?.code === 'string' ? error.code : '';
  const name = typeof error?.name === 'string' ? error.name : '';
  const status = Number(error?.status || error?.statusCode);
  const message = typeof error?.message === 'string' ? error.message : '';
  return code.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 48)
    || (Number.isSafeInteger(status) && status > 0 ? `HTTP_${status}` : '')
    || (name ? `ERR_${name.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40)}` : '')
    || (/fetch|network|timeout|ECONN|ENOTFOUND/i.test(message) ? 'NETWORK' : '')
    || (/permission|not authorized|row.level security/i.test(message) ? 'AUTHORIZATION' : 'unknown');
};
async function tenant() {
  const id = randomUUID();
  const result = await admin.from('tenants').insert({ id, slug: 'kitchen-' + id.slice(0, 12), name: 'Dapur UAT Sintetis', status: 'active' });
  if (result.error) throw new Error(`Synthetic tenant creation failed (${safeFailureCode(result.error)}).`);
  tenants.push(id);
  return id;
}
async function actor(tenantId, permissions = {}) {
  const email = 'kitchen-' + randomUUID() + '@example.test', password = 'Uat-' + randomUUID() + '-Aa1!';
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ok(!created.error && created.data.user, 'Synthetic account creation failed.');
  const uid = created.data.user.id; users.push(uid);
  const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenantId, email,
    display_name: 'Admin Dapur UAT', role: 'admin', status: 'active', module_permissions: permissions });
  assert.ok(!profile.error, 'Synthetic profile creation failed.'); profiles.push(uid);
  const login = await createClient(url, anonKey, options).auth.signInWithPassword({ email, password });
  assert.ok(!login.error && login.data.session, 'Synthetic login failed.');
  return login.data.session.access_token;
}
async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}
try {
  const id = await tenant(), other = await tenant();
  const token = await actor(id), denied = await actor(id, { 'ga.tab.kitchen': false }), outsider = await actor(other);
  const noMovements = await actor(id, { 'ga.field.inventory-movements': false });
  const port = await availablePort(), origin = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { windowsHide: true, stdio: 'ignore', env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'development', SUPABASE_URL: url,
    SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_GA_ASSETS_RUNTIME_ENABLED: 'true',
  } });
  let ready = false;
  for (const deadline = Date.now() + 60000; Date.now() < deadline && server.exitCode === null;) {
    try { const response = await fetch(origin + '/api/ga/kitchen'); ready = response.status === 401; await response.body?.cancel(); } catch { /* Starting. */ }
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, 'Isolated server did not start.');
  async function call(route, access, body, status = 200) {
    const response = await fetch(origin + route, { method: body ? 'POST' : 'GET', redirect: 'error', headers: {
      Authorization: 'Bearer ' + access, ...(body ? { 'Content-Type': 'application/json' } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal(response.status, status, route + ' unexpected status.');
    return response.json();
  }
  const mutate = (payload, requestId = randomUUID(), access = token, status = 200) =>
    call('/api/ga/kitchen', access, { requestId, payload }, status);
  const refs = await admin.from('tenant_reference_items').select('id,domain,code').eq('tenant_id', id)
    .in('domain', ['ga_inventory_category', 'kitchen_inventory_category', 'ga_inventory_unit']).in('code', ['ATK', 'PCS', 'BAHAN_PANGAN']);
  assert.ok(!refs.error, 'Synthetic references unavailable.');
  const category = refs.data.find(r => r.domain === 'ga_inventory_category' && r.code === 'ATK');
  const kitchenCategory = refs.data.find(r => r.domain === 'kitchen_inventory_category' && r.code === 'BAHAN_PANGAN');
  const unit = refs.data.find(r => r.domain === 'ga_inventory_unit' && r.code === 'PCS');
  const missingReferences = [
    !category && 'ga_inventory_category:ATK',
    !kitchenCategory && 'kitchen_inventory_category:BAHAN_PANGAN',
    !unit && 'ga_inventory_unit:PCS',
  ].filter(Boolean);
  assert.deepEqual(missingReferences, [], 'Synthetic tenant is missing seeded references: ' + missingReferences.join(', '));
  const inventory = await mutate({ action: 'stock-create', item: { action: 'create',
    categoryReferenceId: kitchenCategory.id, unitReferenceId: unit.id, name: 'Bahan UAT', initialQuantity: 10, minimumQuantity: 0, unitCost: 0, location: 'Dapur UAT' } });
  await mutate({ action: 'stock-create', item: { action: 'create', categoryReferenceId: category.id, unitReferenceId: unit.id,
    name: 'Kategori Facilities ditolak', initialQuantity: 1, minimumQuantity: 0 } }, randomUUID(), token, 400);
  const facilities = await call('/api/ga/assets-snapshot', token);
  assert.ok(Array.isArray(facilities.inventory) && !facilities.inventory.some(item => item.id === inventory.id), 'Kitchen stock must not appear in Facilities.');
  const generalItem = name => call('/api/ga/inventory', token, { action: 'create', clientRequestId: randomUUID(),
    name, categoryReferenceId: category.id, unitReferenceId: unit.id, initialQuantity: 5, minimumQuantity: 0, location: 'Facilities UAT' }, 201);
  const equipment = await generalItem('Peralatan dapur UAT'), ingredient = await generalItem('Bahan pindahan UAT');
  const historyInventory = await mutate({ action: 'stock-create', item: { action: 'create',
    categoryReferenceId: kitchenCategory.id, unitReferenceId: unit.id, name: 'Bahan riwayat UAT', initialQuantity: 1, minimumQuantity: 0 } });
  for (let index = 0; index < 21; index++) await mutate({ action: 'stock-adjust', item: {
    itemId: historyInventory.id, delta: 1, reason: 'Mutasi Kitchen UAT',
  } });
  const scoped = await call('/api/ga/assets-snapshot', token);
  assert.equal(scoped.movementCount, 2, 'Kitchen movements must not affect the Facilities count.');
  assert.ok(scoped.movements.length === 2 && scoped.movements.every(m => [equipment.id, ingredient.id].includes(m.item_id)),
    'Recent Kitchen movements must not displace Facilities history.');
  const restricted = await call('/api/ga/assets-snapshot', noMovements);
  assert.equal(restricted.movementCount, null);
  assert.deepEqual(restricted.movements, []);
  const candidates = await call('/api/ga/kitchen/transfer-candidates', token);
  assert.ok(candidates.records.some(item => item.id === ingredient.id && item.category), 'Transfer candidates include their category.');
  await mutate({ action: 'stock-transfer', itemId: equipment.id }, randomUUID(), token, 400);
  await mutate({ action: 'stock-transfer', itemId: ingredient.id, classification: 'kitchen-consumable' }, randomUUID(), denied, 403);
  const transferId = randomUUID(), transfer = { action: 'stock-transfer', itemId: ingredient.id, categoryId: kitchenCategory.id, classification: 'kitchen-consumable' };
  await mutate(transfer, transferId);
  await mutate(transfer, transferId);
  const remaining = await call('/api/ga/assets-snapshot', token);
  assert.ok(remaining.inventory.some(item => item.id === equipment.id) && !remaining.inventory.some(item => item.id === ingredient.id),
    'Equipment remains in Facilities while the confirmed ingredient moves to Kitchen.');
  assert.equal(remaining.movementCount, 1, 'Transferred Kitchen stock is removed from the Facilities movement count.');
  assert.ok(remaining.movements.every(m => m.item_id === equipment.id), 'Facilities history only contains Facilities stock after transfer.');
  assert.ok((await call('/api/ga/kitchen', token)).inventory.some(item => item.id === ingredient.id && Number(item.quantity) === 5),
    'Transfer preserves the ingredient balance.');
  const recipe = await mutate({ action: 'recipe', name: 'Menu UAT', yield: 2, allergens: ['egg'], reviewed: true,
    ingredients: [{ itemId: inventory.id, quantity: 3 }] });
  const plan = await mutate({ action: 'plan', recipeId: recipe.id, date: '2026-12-21', meal: 'lunch', portions: 3 });
  const key = randomUUID(), payload = { action: 'produce', planId: plan.id };
  await mutate(payload, key);
  assert.equal((await mutate(payload, key)).alreadyApplied, true);
  await mutate(payload, randomUUID(), token, 409);
  await mutate(payload, randomUUID(), outsider, 404);
  await call('/api/ga/kitchen', denied, undefined, 403);
  assert.equal((await call('/api/ga/kitchen', outsider)).plans.length, 0);
  const snapshot = await call('/api/ga/kitchen', token);
  assert.equal(Number(snapshot.inventory.find(i => i.id === inventory.id).quantity), 4);
  assert.equal(snapshot.plans.find(p => p.id === plan.id).status, 'produced');
  const facilitiesAfterProduction = await call('/api/ga/assets-snapshot', token);
  assert.equal(facilitiesAfterProduction.movementCount, 1, 'Kitchen recipe production does not add Facilities movements.');
  assert.ok(facilitiesAfterProduction.movements.every(m => m.item_id === equipment.id),
    'Kitchen recipe production leaves the Facilities history on Facilities stock only.');
  assert.equal(Number(facilitiesAfterProduction.inventory.find(item => item.id === equipment.id)?.quantity), 5,
    'Kitchen recipe production does not change Facilities stock.');
  const actualPlan = await mutate({ action: 'plan', recipeId: recipe.id, date: '2026-12-22', meal: 'lunch', portions: 2 });
  const actual = { action: 'produce-actual', planId: actualPlan.id, actualPortions: 1,
    items: [{ itemId: inventory.id, quantity: 2 }], reason: 'Porsi aktual lebih sedikit' };
  const actualKey = randomUUID();
  await mutate(actual, randomUUID(), denied, 403);
  await mutate(actual, actualKey);
  assert.equal((await mutate(actual, actualKey)).alreadyApplied, true);
  const actualSnapshot = await call('/api/ga/kitchen', token);
  assert.equal(Number(actualSnapshot.inventory.find(i => i.id === inventory.id).quantity), 2);
  assert.equal(actualSnapshot.productions.find(p => p.planId === actualPlan.id).actualPortions, 1);
  assert.equal(actualSnapshot.productions.find(p => p.planId === actualPlan.id).reason, actual.reason);
  const facilitiesAfterActualProduction = await call('/api/ga/assets-snapshot', token);
  assert.equal(facilitiesAfterActualProduction.movementCount, 1, 'Actual Kitchen production does not add Facilities movements.');
  assert.ok(facilitiesAfterActualProduction.movements.every(m => m.item_id === equipment.id),
    'Actual Kitchen production leaves the Facilities history on Facilities stock only.');
  assert.equal(Number(facilitiesAfterActualProduction.inventory.find(item => item.id === equipment.id)?.quantity), 5,
    'Actual Kitchen production does not change Facilities stock.');
  assert.equal((await call('/api/ga/kitchen', outsider)).productions.length, 0);
  console.log('Dapur HTTP UAT passed: recipe, plan, stock, replay and tenant permissions.');
} finally {
  server?.kill();
  try { await isolateSyntheticTenantFixture(admin, { tenantIds: tenants, userIds: profiles }); }
  finally { for (const uid of users.filter(id => !profiles.includes(id))) {
    const result = await admin.auth.admin.updateUserById(uid, { ban_duration: '876600h' });
    if (result.error) throw new Error('Synthetic account isolation failed.');
  } }
}
