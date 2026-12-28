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
  let server, failure;
  const serverDiagnostics = new Set();
  try {
    async function createTenant() {
      const id = randomUUID();
      await insert(admin, 'tenants', { id, slug: 'intelligence-uat-' + id.slice(0, 12), name: 'UAT domain sintetis', status: 'active' });
      tenantIds.push(id);
      return id;
    }
    async function createActor(tenantId, role, permissions = {}) {
      const email = 'domain-uat-' + randomUUID() + '@example.test';
      const password = 'Uat-' + randomUUID() + '-Aa1!';
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error('Auth fixture failed (' + safeCode(created.error) + ').');
      const uid = created.data.user.id;
      userIds.push(uid);
      await insert(admin, 'profiles', { user_id: uid, tenant_id: tenantId, email, display_name: 'UAT ' + role,
        role, status: 'active', module_permissions: permissions });
      const auth = createClient(url, anonKey, options);
      const signed = await auth.auth.signInWithPassword({ email, password });
      if (signed.error || !signed.data.session?.access_token) throw new Error('Fixture sign-in failed.');
      return { uid, token: signed.data.session.access_token };
    }
    async function seedDashboardSnapshot(tenantId, actorUserId, stages, incomeAmount) {
      const gradeReference = await admin.rpc('ensure_tenant_reference_item', {
        p_tenant_id: tenantId,
        p_domain: 'academic_grade_level',
        p_name: 'Jenjang UAT',
        p_actor_user_id: actorUserId,
      });
      if (gradeReference.error || !gradeReference.data) {
        throw new Error('Fixture academic grade reference failed (' + safeCode(gradeReference.error) + ').');
      }
      await insert(admin, 'candidates', stages.map(stage => ({
        tenant_id: tenantId,
        registration_id: 'DASH-' + randomUUID(),
        name: 'Uji ringkasan sintetis',
        grade: 'Jenjang UAT',
        stage,
      })));
      await insert(admin, 'finance_ledger', {
        tenant_id: tenantId,
        entry_type: 'income',
        source_type: 'bill',
        source_id: randomUUID(),
        description: 'Penerimaan sintetis untuk uji ringkasan',
        amount: incomeAmount,
        actor_user_id: actorUserId,
        posted_at: new Date().toISOString(),
      });
    }
    const tenant = await createTenant();
    const otherTenant = await createTenant();
    const allowed = await createActor(tenant, 'admin');
    const noField = await createActor(tenant, 'admin', { 'intelligence.field.tahfidz-leaderboard': false, 'dashboard.field.operational-signals': false });
    const noExport = await createActor(tenant, 'admin', { 'dashboard.action.export-summary': false });
    const signalsOnly = await createActor(tenant, 'admin', {
      'dashboard.field.admissions-summary': false, 'dashboard.field.student-summary': false,
      'dashboard.field.finance-summary': false, 'dashboard.field.operational-signals': true,
    });
    const noTab = await createActor(tenant, 'admin', { 'intelligence.tab.tahfidz-ai': false });
    const teacher = await createActor(tenant, 'ustadz');
    const otherTenantAdmin = await createActor(otherTenant, 'admin');
    await seedDashboardSnapshot(tenant, allowed.uid, ['Registered', 'Accepted'], 125000);
    await seedDashboardSnapshot(otherTenant, otherTenantAdmin.uid, ['Registered'], 70000);
    const port = await portNumber();
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.env.ERP4_CHECKOUT || process.cwd(),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_TAHFIDZ_RUNTIME_ENABLED: 'true', SUPABASE_DASHBOARD_RUNTIME_ENABLED: 'true',
        SUPABASE_SYSTEM_SETTINGS_RUNTIME_ENABLED: 'true', ERP4_DASHBOARD_UAT_DIAGNOSTICS: 'true' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let serverDiagnosticBuffer = '';
    server.stderr?.on('data', chunk => {
      serverDiagnosticBuffer += String(chunk);
      for (const marker of ['ERP4 dashboard identity unavailable', 'ERP4 dashboard unexpected error', 'ERP4 dashboard layout optional-column fallback']) {
        if (serverDiagnosticBuffer.includes(marker)) serverDiagnostics.add(marker);
      }
      const layoutReady = serverDiagnosticBuffer.match(/ERP4 dashboard layout route ready\s+{"trace":(\d+),"customizable":(true|false),"status":(\d+)\}/);
      if (layoutReady) serverDiagnostics.add('ERP4 dashboard layout route ready trace=' + layoutReady[1] + ' customizable=' + layoutReady[2] + ' status=' + layoutReady[3]);
      const layoutCaught = serverDiagnosticBuffer.match(/ERP4 dashboard layout route caught\s+{"type":"([A-Za-z0-9_.-]{1,64})","code":"([A-Za-z0-9_.-]{1,32})"\}/);
      if (layoutCaught) serverDiagnostics.add('ERP4 dashboard layout route caught type=' + layoutCaught[1] + ' code=' + layoutCaught[2]);
      const layoutFinish = serverDiagnosticBuffer.match(/ERP4 dashboard layout request finished\s+{"trace":(\d+),"status":(\d+)\}/);
      if (layoutFinish) serverDiagnostics.add('ERP4 dashboard layout finished trace=' + layoutFinish[1] + ' status=' + layoutFinish[2]);
      const tenantError = serverDiagnosticBuffer.match(/ERP4 dashboard tenant resolution unavailable\s+\{"status":\d+(?:,"code":"([A-Za-z0-9_.-]{1,32})")?\}/);
      if (tenantError) serverDiagnostics.add('ERP4 dashboard tenant resolution unavailable code=' + (tenantError[1] || 'none'));
      const upstreamError = serverDiagnosticBuffer.match(/ERP4 dashboard upstream unavailable\s+\{"resource":"([^"\r\n]{1,96})","status":\d+,"code":"([A-Za-z0-9_.-]{1,32})"\}/);
      if (upstreamError) serverDiagnostics.add('ERP4 dashboard upstream unavailable resource=' + upstreamError[1] + ' code=' + upstreamError[2]);
      const dashboardDataError = serverDiagnosticBuffer.match(/ERP4 dashboard data unavailable\s+\{"route":"([^"\r\n]{1,96})","status":\d+(?:,"code":"([A-Za-z0-9_.-]{1,32})")?\}/);
      if (dashboardDataError) {
        serverDiagnostics.add('ERP4 dashboard data unavailable route=' + dashboardDataError[1] + ' code=' + (dashboardDataError[2] || 'none'));
        serverDiagnosticBuffer = '';
      }
    });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(origin + '/api/tahfidz/leaderboard');
        ready = response.status === 401;
        await response.body?.cancel();
        if (ready) break;
      } catch {}
      await sleep(250);
    }
    if (!ready) throw new Error('Local UAT API did not start.');
    async function check(actor, query, expected) {
      const response = await fetch(origin + '/api/tahfidz/leaderboard?' + query, {
        headers: { Authorization: 'Bearer ' + actor.token }, redirect: 'error',
      });
      const data = await response.json().catch(() => ({}));
      if (response.status !== expected) throw new Error('Leaderboard expected ' + expected + ' got ' + response.status
        + ' (' + String(data.error || '').replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 90) + ').');
      if (expected === 200) assert.ok(Array.isArray(data.students), 'Leaderboard response has student rows');
    }
    await check(allowed, 'limit=5&surface=intelligence', 200);
    await check(noField, 'limit=5&surface=intelligence', 403);
    await check(noTab, 'limit=5&surface=intelligence', 403);
    await check(teacher, 'limit=5&surface=intelligence', 403);
    await check(noField, 'limit=5', 200);
    await check(allowed, 'limit=5&surface=unknown', 400);
    async function request(actor, path, status, method = 'GET', body) {
      const response = await fetch(origin + path, { method, redirect: 'error',
        headers: { Authorization: 'Bearer ' + actor.token, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const data = await response.json().catch(() => ({}));
      if (response.status !== status) throw new Error(path.split('?')[0] + ' expected ' + status + ' got ' + response.status
        + ' (code=' + safeCode(data.code) + '; ' + String(data.error || '').replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 90) + ').');
      return data;
    }
    const widgetIds = ['admissions','students','outstanding','wallet','cashflow','admission-chart','cashflow-chart','cashflow-trend','payment-status'];
    const layout = [...widgetIds].reverse().map((id, index) => ({ id, visible: id !== 'admissions', width: index % 3 === 0 ? 4 : index % 2 === 0 ? 2 : 1 }));
    assert.equal((await request(allowed, '/api/dashboard/layout', 200)).layout, null);
    await request(teacher, '/api/dashboard/layout', 403);
    await request(allowed, '/api/dashboard/layout', 403, 'PUT', { userId: noExport.uid, layout });
    await request(allowed, '/api/dashboard/layout', 400, 'PUT', { userId: allowed.uid, layout: [] });
    assert.deepEqual((await request(allowed, '/api/dashboard/layout', 200, 'PUT', { userId: allowed.uid, layout })).layout, layout);
    assert.deepEqual((await request(allowed, '/api/dashboard/layout', 200)).layout, layout);
    assert.equal((await request(noExport, '/api/dashboard/layout', 200)).layout, null);
    const otherTenantLayout = widgetIds.map((id, index) => ({ id, visible: index % 2 === 0, width: index % 3 === 0 ? 2 : 1 }));
    assert.equal((await request(otherTenantAdmin, '/api/dashboard/layout', 200)).layout, null);
    await request(allowed, '/api/dashboard/layout', 403, 'PUT', { userId: otherTenantAdmin.uid, layout: otherTenantLayout });
    assert.deepEqual((await request(otherTenantAdmin, '/api/dashboard/layout', 200, 'PUT', { userId: otherTenantAdmin.uid, layout: otherTenantLayout })).layout, otherTenantLayout);
    assert.deepEqual((await request(otherTenantAdmin, '/api/dashboard/layout', 200)).layout, otherTenantLayout);
    assert.deepEqual((await request(allowed, '/api/dashboard/layout', 200)).layout, layout, 'A second tenant cannot replace the first tenant user layout');
    const tenantSnapshot = await request(allowed, '/api/dashboard/snapshot?period=year', 200);
    assert.equal(tenantSnapshot.ppdb.total, 2, 'PPDB summary counts only records from the active tenant');
    assert.equal(tenantSnapshot.ppdb.accepted, 1, 'PPDB summary classifies the accepted candidate');
    assert.deepEqual(tenantSnapshot.ppdb.stages, [
      { stage: 'Accepted', count: 1 },
      { stage: 'Registered', count: 1 },
    ], 'PPDB stage chart uses aggregate counts without candidate identities');
    assert.equal(tenantSnapshot.finance.periodIncome, 125000, 'finance summary includes only active-tenant posted income');
    const otherTenantSnapshot = await request(otherTenantAdmin, '/api/dashboard/snapshot?period=year', 200);
    assert.equal(otherTenantSnapshot.ppdb.total, 1, 'a second tenant receives its own candidate count');
    assert.equal(otherTenantSnapshot.finance.periodIncome, 70000, 'a second tenant receives only its own ledger total');
    for (const view of ['executive', 'predictive', 'tahfidz-ai', 'warehouse', 'knowledge']) {
      const snapshot = await request(allowed, '/api/dashboard/snapshot?surface=intelligence&view=' + view, 200);
      assert.ok(snapshot.ppdb && snapshot.finance && Array.isArray(snapshot.operationalSignals));
    }
    await request(teacher, '/api/dashboard/snapshot?surface=intelligence', 403);
    await request(noTab, '/api/dashboard/snapshot?surface=intelligence&view=tahfidz-ai', 403);
    const limited = await request(signalsOnly, '/api/dashboard/snapshot', 200);
    await request(allowed, '/api/dashboard/snapshot?surface=dashboard&export=1', 200);
    await request(noExport, '/api/dashboard/snapshot?surface=dashboard&export=1', 403);
    await request(noExport, '/api/dashboard/snapshot?surface=dashboard', 200);
    await request(allowed, '/api/dashboard/snapshot?surface=intelligence&export=1', 403);
    assert.deepEqual(limited.ppdb, { enabled: false });
    assert.deepEqual(limited.finance, { enabled: false });
    assert.ok(Array.isArray(limited.operationalSignals));
    const noIndicators = await request(noField, '/api/dashboard/snapshot', 200);
    assert.deepEqual(noIndicators.operationalSignals, []);
    const cohort = await request(allowed, '/api/intelligence/tahfidz-halaqah', 200);
    assert.ok(Array.isArray(cohort.groups) && typeof cohort.startMonth === 'string');
    await request(noField, '/api/intelligence/tahfidz-halaqah', 403);
    await request(noTab, '/api/intelligence/tahfidz-halaqah', 403);
    await request(teacher, '/api/intelligence/tahfidz-halaqah', 403);
    const settings = await request(allowed, '/api/system/settings', 200);
    assert.ok(!settings.settings || (!('integrations' in settings.settings) && !('permissions' in settings.settings)));
    await request(allowed, '/api/system/settings', 403, 'PUT', {});
    console.log('Intelligence, dashboard and settings permission UAT passed.');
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
  if (failure) {
    const diagnostic = serverDiagnostics.size ? ' [' + [...serverDiagnostics].join(', ') + ']' : '';
    throw new Error(String(failure?.message || 'unknown failure') + diagnostic);
  }
}
main().catch(error => {
  console.error('Intelligence UAT failed: ' + String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted-key]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]').slice(0, 600));
  process.exitCode = 1;
});
