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
    const foreign = await createActor(foreignTenant, 'admin');
    await insert(admin, 'organization_units', [
      { tenant_id: tenant, code: 'OPS-UAT', name: 'Operasi', unit_type: 'pesantren', created_by_user_id: manager.uid, updated_by_user_id: manager.uid },
      { tenant_id: foreignTenant, code: 'OPS-UAT', name: 'Operasi', unit_type: 'pesantren', created_by_user_id: foreign.uid, updated_by_user_id: foreign.uid },
    ]);
    await insert(admin, 'tenant_reference_items', [
      { tenant_id: tenant, domain: 'hris_job_title', code: 'DRIVER-UAT', name: 'Pengemudi', description: 'Jabatan pengemudi pengujian armada', created_by_user_id: manager.uid, updated_by_user_id: manager.uid },
      { tenant_id: foreignTenant, domain: 'hris_job_title', code: 'DRIVER-UAT', name: 'Pengemudi', description: 'Jabatan pengemudi pengujian armada', created_by_user_id: foreign.uid, updated_by_user_id: foreign.uid },
    ]);
    const driverId = randomUUID(), foreignDriverId = randomUUID();
    await insert(admin, 'hris_employees', [
      { id: driverId, tenant_id: tenant, employee_number: 'DRV-UAT', full_name: 'Pengemudi UAT',
        job_title: 'Pengemudi', department: 'Operasi', created_by_user_id: manager.uid, updated_by_user_id: manager.uid },
      { id: foreignDriverId, tenant_id: foreignTenant, employee_number: 'DRV-OTHER', full_name: 'Pengemudi Lain',
        job_title: 'Pengemudi', department: 'Operasi', created_by_user_id: foreign.uid, updated_by_user_id: foreign.uid },
    ]);
    const ref = {};
    const rows = [
      ['finance_expense_category', 'Biaya Uji'], ['ga_asset_category', 'Aset Uji'],
      ['ga_inventory_category', 'Inventaris Uji'], ['ga_inventory_unit', 'Satuan Uji'],
      ['facility_resource', 'Aula Uji'],
    ].map(([domain, name], index) => {
      const id = randomUUID(); ref[domain] = id;
      return { id, tenant_id: tenant, domain, code: 'UAT-' + index, name,
        description: 'Referensi sintetis untuk pengujian integrasi', status: 'active',
        created_by_user_id: manager.uid, updated_by_user_id: manager.uid };
    });
    await insert(admin, 'tenant_reference_items', rows);
    const foreignRef = randomUUID();
    await insert(admin, 'tenant_reference_items', { id: foreignRef, tenant_id: foreignTenant,
      domain: 'finance_expense_category', code: 'FOREIGN', name: 'Kategori asing',
      description: 'Referensi tenant pembanding sintetis', status: 'active',
      created_by_user_id: foreign.uid, updated_by_user_id: foreign.uid });
    const vehicleCategory = await admin.from('tenant_reference_items').select('id')
      .eq('tenant_id', tenant).eq('domain', 'ga_asset_category').eq('code', 'KENDARAAN').eq('status', 'active').single();
    if (vehicleCategory.error || !vehicleCategory.data?.id) throw new Error('Seeded vehicle category unavailable.');
    const vehicleRef = vehicleCategory.data.id;
    const port = await portNumber();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_ENTERPRISE_UNITS_RUNTIME_ENABLED: 'true', SUPABASE_FINANCE_RUNTIME_ENABLED: 'true',
        SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED: 'true', SUPABASE_GA_ASSETS_RUNTIME_ENABLED: 'true',
        SUPABASE_FACILITY_BOOKINGS_RUNTIME_ENABLED: 'true', SUPABASE_CRM_RUNTIME_ENABLED: 'true' },
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/enterprise/units/snapshot');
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
    const unitInput = { action: 'create', clientRequestId: randomUUID(),
      unit: { code: 'UAT-UNIT', name: 'Unit Uji', unitType: 'pesantren', location: 'Kampus Uji' } };
    const unit = await call(manager, '/api/enterprise/units/mutations', unitInput, 201);
    assert.ok(unit.unit?.id, 'Unit created');
    const unitReplay = await call(manager, '/api/enterprise/units/mutations', unitInput, 200);
    assert.equal(unitReplay.unit.id, unit.unit.id, 'Unit replay');
    await call(teacher, '/api/enterprise/units/mutations', unitInput, 403);

    const draft = { action: 'save_draft', clientRequestId: randomUUID(), plan: {
      unitId: unit.unit.id, periodLabel: 'Periode Uji', periodStart: '2026-01-01', periodEnd: '2026-12-31',
      lines: [{ categoryReferenceId: ref.finance_expense_category, allocatedAmount: 100000 }],
    } };
    const plan = await call(manager, '/api/erp/budget/mutations', draft, 201);
    assert.ok(plan.planId, 'Budget created');
    assert.equal((await call(manager, '/api/erp/budget/mutations', draft, 200)).planId, plan.planId, 'Budget replay');
    await call(manager, '/api/erp/budget/mutations', { ...draft, clientRequestId: randomUUID(),
      plan: { ...draft.plan, lines: [{ categoryReferenceId: foreignRef, allocatedAmount: 100000 }] } }, 400);
    await call(teacher, '/api/erp/budget/mutations', draft, 403);
    await call(manager, '/api/erp/budget/mutations', { action: 'approve', planId: plan.planId, clientRequestId: randomUUID() }, 200);
    await call(manager, '/api/erp/budget/mutations', { action: 'close', planId: plan.planId, clientRequestId: randomUUID() }, 200);
    const budget = await call(manager, '/api/erp/budget/snapshot', undefined, 200);
    assert.ok(budget.plans.some(row => row.id === plan.planId && row.unitId === unit.unit.id && row.status === 'closed'), 'Budget unit and state');
    const foreignBudget = await call(foreign, '/api/erp/budget/snapshot', undefined, 200);
    assert.ok(!foreignBudget.plans.some(row => row.id === plan.planId), 'Budget tenant isolation');

    const assetInput = { action: 'create', clientRequestId: randomUUID(), assetCode: 'AST-UAT',
      name: 'Aset Pengujian', categoryReferenceId: ref.ga_asset_category, location: 'Aula Uji', condition: 'Baik' };
    const asset = await call(manager, '/api/ga/assets', assetInput, 201);
    const assetReplay = await call(manager, '/api/ga/assets', assetInput, 201);
    assert.ok(asset.id && assetReplay.id === asset.id && assetReplay.replayed === true, 'Asset replay');
    await call(manager, '/api/ga/assets', { action: 'opname', id: asset.id, clientRequestId: randomUUID(), condition: 'Perlu Servis' }, 201);
    const vehicle = await call(manager, '/api/ga/assets', { ...assetInput, clientRequestId: randomUUID(),
      assetCode: 'KND-UAT', name: 'Kendaraan Uji', categoryReferenceId: vehicleRef, custodian: 'Petugas Uji' }, 201);
    async function setManagerPermissions(permissions) {
      const result = await admin.from('profiles').update({ module_permissions: permissions }).eq('user_id', manager.uid).eq('tenant_id', tenant);
      if (result.error) throw new Error('Fixture permissions failed (' + safeCode(result.error) + ').');
    }
    try {
      await setManagerPermissions({ 'ga.tab.facilities': false, 'ga.field.fleet-custodian': false });
      const fleet = await call(manager, '/api/ga/fleet', undefined, 200);
      assert.deepEqual(fleet.facilities.map(row => row.id), [vehicle.id], 'Only fleet assets visible');
      assert.equal(fleet.facilities[0].custodian, null, 'Fleet custodian field restricted');
      assert.equal(Object.hasOwn(fleet.facilities[0], 'acquisition_value'), false, 'No financial fields');
      const fleetInput = { action: 'create', clientRequestId: randomUUID(), assetCode: 'AUTO',
        name: 'Armada UAT', categoryReferenceId: vehicleRef, location: 'Pool UAT', condition: 'Baik' };
      const createdFleet = await call(manager, '/api/ga/fleet', fleetInput, 201);
      assert.equal((await call(manager, '/api/ga/fleet', fleetInput, 201)).replayed, true, 'Fleet replay');
      await call(manager, '/api/ga/fleet', { ...fleetInput, clientRequestId: randomUUID(), categoryReferenceId: ref.ga_asset_category }, 403);
      await call(manager, '/api/ga/fleet', { action: 'opname', id: asset.id, condition: 'Perlu Servis', clientRequestId: randomUUID() }, 403);
      await call(manager, '/api/ga/fleet', { action: 'update', id: vehicle.id, name: 'Kendaraan diperbarui', location: 'Pool', condition: 'Baik', clientRequestId: randomUUID() }, 201);
      await call(manager, '/api/ga/fleet', { action: 'opname', id: createdFleet.id, condition: 'Perlu Servis', clientRequestId: randomUUID() }, 201);
      const drivers = await call(manager, '/api/ga/fleet/drivers?q=Pengemudi', undefined, 200);
      assert.deepEqual(drivers.map(d => d.id), [driverId], 'Driver search is tenant scoped');
      const departure = { requestId: randomUUID(), payload: { action: 'depart', facilityId: createdFleet.id,
        driverId, destination: 'Kampus UAT', purpose: 'Antar barang', odometer: 100 } };
      await call(manager, '/api/ga/fleet/trips', { ...departure, requestId: randomUUID(),
        payload: { ...departure.payload, driverId: foreignDriverId } }, 404);
      const trip = await call(manager, '/api/ga/fleet/trips', departure, 201);
      assert.equal((await call(manager, '/api/ga/fleet/trips', departure, 201)).replayed, true, 'Trip replay');
      await call(manager, '/api/ga/fleet/trips', { ...departure, requestId: randomUUID() }, 409);
      const trips = await call(manager, '/api/ga/fleet/trips', undefined, 200);
      assert.ok(trips.rows.some(t => t.id === trip.id && t.driver.full_name === 'Pengemudi UAT'
        && t.asset.name === 'Armada UAT'), 'Trip relations read back');
      assert.ok(!(await call(foreign, '/api/ga/fleet/trips', undefined, 200)).rows.some(t => t.id === trip.id), 'Trip tenant isolation');
      await call(manager, '/api/ga/fleet/trips', { requestId: randomUUID(), payload: { action: 'return', tripId: trip.id, odometer: 99 } }, 400);
      const returned = { requestId: randomUUID(), payload: { action: 'return', tripId: trip.id, odometer: 120 } };
      await call(manager, '/api/ga/fleet/trips', returned, 201);
      assert.equal((await call(manager, '/api/ga/fleet/trips', returned, 201)).replayed, true, 'Return replay');
      await setManagerPermissions({ 'ga.tab.facilities': false, 'ga.action.record-fleet-trip': false });
      await call(manager, '/api/ga/fleet/drivers?q=Pengemudi', undefined, 403);
      await call(manager, '/api/ga/fleet/trips', departure, 403);
      await setManagerPermissions({ 'ga.tab.facilities': false, 'ga.action.manage-fleet': false });
      await call(manager, '/api/ga/fleet', fleetInput, 403);
      await call(manager, '/api/ga/fleet', { action: 'opname', id: vehicle.id, condition: 'Baik', clientRequestId: randomUUID() }, 201);
      await setManagerPermissions({ 'ga.tab.facilities': false, 'ga.action.inspect-fleet': false });
      await call(manager, '/api/ga/fleet', { action: 'opname', id: vehicle.id, condition: 'Baik', clientRequestId: randomUUID() }, 403);
      await setManagerPermissions({ 'ga.tab.fleet': false });
      await call(manager, '/api/ga/fleet', undefined, 403);
      await call(teacher, '/api/ga/fleet', undefined, 403);
    } finally { await setManagerPermissions({}); }
    const foreignFleet = await call(foreign, '/api/ga/fleet', undefined, 200);
    assert.ok(!foreignFleet.facilities.some(row => row.id === vehicle.id), 'Fleet tenant isolation');
    const service = { scope: "facilities", requestId: randomUUID(), payload: { facilityId: asset.id,
      performedOn: "2020-01-01", serviceType: "preventive", condition: "Perlu Servis", notes: "Pemeriksaan berkala UAT" } };
    const serviceResult = await call(manager, "/api/ga/maintenance", service, 201);
    assert.equal((await call(manager, "/api/ga/maintenance", service, 201)).replayed, true, "Service replay");
    await call(manager, "/api/ga/maintenance", { ...service, requestId: randomUUID(), scope: "fleet" }, 403);
    const historyService = await call(manager, "/api/ga/maintenance?scope=facilities", undefined, 200);
    assert.ok(historyService.rows.some(row => row.id === serviceResult.id && row.asset_code), "Service history readback");
    assert.ok(!(await call(foreign, "/api/ga/maintenance?scope=facilities", undefined, 200)).rows.some(row => row.id === serviceResult.id), "Service tenant isolation");
    await setManagerPermissions({ "ga.action.record-asset-maintenance": false });
    try { await call(manager, "/api/ga/maintenance", { ...service, requestId: randomUUID() }, 403); }
    finally { await setManagerPermissions({}); }
    const inventoryInput = { action: 'create', clientRequestId: randomUUID(), itemCode: 'INV-UAT',
      name: 'Inventaris Pengujian', categoryReferenceId: ref.ga_inventory_category,
      unitReferenceId: ref.ga_inventory_unit, initialQuantity: 10, minimumQuantity: 2, location: 'Aula Uji' };
    const inventory = await call(manager, '/api/ga/inventory', inventoryInput, 201);
    const adjustment = { itemId: inventory.id, delta: -2, reason: 'Pemakaian uji', clientRequestId: randomUUID() };
    const stock = await call(manager, '/api/ga/stock-adjustments', adjustment, 201);
    assert.equal(stock.balance, 8, 'Inventory balance');
    assert.equal((await call(manager, '/api/ga/stock-adjustments', adjustment, 201)).replayed, true, 'Inventory replay');
    const ga = await call(manager, '/api/ga/assets-snapshot', undefined, 200);
    assert.ok(ga.facilities.some(row => row.id === asset.id && row.condition === 'Perlu Servis')
      && ga.inventory.some(row => row.id === inventory.id && row.quantity === 8), 'Assets and inventory readback');

    const bookingInput = { action: 'create', clientRequestId: randomUUID(), facilityReferenceId: ref.facility_resource,
      date: '2026-12-20', startTime: '09:00', endTime: '10:00', purpose: 'Rapat Uji', booker: 'Unit Uji' };
    const booking = await call(manager, '/api/facility-bookings', bookingInput, 201);
    assert.equal((await call(manager, '/api/facility-bookings', bookingInput, 201)).id, booking.id, 'Booking replay');
    await call(manager, '/api/facility-bookings', { ...bookingInput, clientRequestId: randomUUID() }, 409);
    await call(manager, '/api/facility-bookings', { action: 'cancel', id: booking.id, reason: 'Uji selesai', clientRequestId: randomUUID() }, 201);
    const bookings = await call(manager, '/api/facility-bookings', undefined, 200);
    assert.ok(bookings.bookings.some(row => row.id === booking.id && row.status === 'Cancelled'), 'Booking cancellation');

    const contactInput = { contact: { clientRequestId: randomUUID(), contactType: 'partner', name: 'Mitra Uji',
      lifecycleStage: 'lead', marketingConsent: 'unknown' } };
    const contact = await call(manager, '/api/crm/contacts', contactInput, 201);
    assert.equal((await call(manager, '/api/crm/contacts', contactInput, 200)).contactId, contact.contactId, 'Contact replay');
    const interaction = { interaction: { clientRequestId: randomUUID(), contactId: contact.contactId,
      interactionType: 'note', direction: 'internal', subject: 'Catatan Uji', summary: 'Interaksi sintetis' } };
    const note = await call(manager, '/api/crm/interactions', interaction, 201);
    assert.equal((await call(manager, '/api/crm/interactions', interaction, 200)).interactionId, note.interactionId, 'Interaction replay');
    const history = await call(manager, '/api/crm/contacts/' + contact.contactId + '/interactions', undefined, 200);
    assert.ok(history.interactions.some(row => row.id === note.interactionId), 'CRM interaction readback');
    await call(foreign, '/api/crm/contacts/' + contact.contactId + '/interactions', undefined, 404);
    console.log('Unit, budget, assets, facility booking and CRM UAT passed with isolated synthetic tenants.');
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
