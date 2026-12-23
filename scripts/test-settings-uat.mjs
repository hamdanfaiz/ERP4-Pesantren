import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

// SuperAdmin fixtures are permitted only inside the isolated GitHub runner.
async function main() {
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_OS !== 'Linux'
    || process.env.ERP4_SUPABASE_TEST_TARGET !== 'local') {
    throw new Error('Settings write UAT requires an isolated local GitHub runner.');
  }
  const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment();
  if (target !== 'local') throw new Error('Settings write UAT is local only.');
  assertSyntheticUatTarget(target, url);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, options);
  const tenantIds = [], userIds = [];
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let server, failure;
  async function insert(table, row) {
    const { error } = await admin.from(table).insert(row);
    if (error) throw new Error('Synthetic ' + table + ' insert failed (' + String(error.code || 'unknown') + ').');
  }
  async function tenant() {
    const id = randomUUID();
    await insert('tenants', { id, slug: 'settings-uat-' + id.slice(0, 12), name: 'Pesantren Uji Pengaturan', status: 'active' });
    tenantIds.push(id);
    return id;
  }
  async function actor(tenantId, role) {
    const email = 'settings-uat-' + randomUUID() + '@example.test';
    const password = 'Uat-' + randomUUID() + '-Aa1!';
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error || !created.data.user) throw new Error('Synthetic Auth creation failed.');
    const uid = created.data.user.id;
    userIds.push(uid);
    await insert('profiles', { user_id: uid, tenant_id: tenantId, email, display_name: 'UAT Pengaturan',
      role, status: 'active', module_permissions: { settings: true } });
    const auth = createClient(url, anonKey, options);
    const login = await auth.auth.signInWithPassword({ email, password });
    if (login.error || !login.data.session?.access_token) throw new Error('Synthetic login failed.');
    return { uid, token: login.data.session.access_token };
  }
  try {
    const a = await tenant(), b = await tenant();
    const superAdmin = await actor(a, 'super_admin');
    const ordinaryAdmin = await actor(a, 'admin');
    const otherTenant = await actor(b, 'super_admin');
    const listener = createServer();
    await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
    const port = listener.address().port;
    await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
    const origin = 'http://127.0.0.1:' + port;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      cwd: process.cwd(), env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_SYSTEM_SETTINGS_RUNTIME_ENABLED: 'true', PUBLIC_PORTAL_TENANT_ID: a }, stdio: ['ignore', 'ignore', 'ignore'],
    });
    let ready = false;
    for (const deadline = Date.now() + 45000; Date.now() < deadline && server.exitCode === null;) {
      try {
        const response = await fetch(origin + '/api/system/settings');
        ready = response.status === 401;
        await response.body?.cancel();
        if (ready) break;
      } catch {}
      await sleep(250);
    }
    if (!ready) throw new Error('Local settings API did not start.');
    async function request(who, expected, method = 'GET', body) {
      const response = await fetch(origin + '/api/system/settings', { method, redirect: 'error',
        headers: { Authorization: 'Bearer ' + who.token, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const data = await response.json().catch(() => ({}));
      if (response.status !== expected) throw new Error('Settings expected ' + expected + ' got ' + response.status + '.');
      return data;
    }
    const initial = await request(superAdmin, 200);
    assert.equal(initial.settings, null, 'New tenant has no saved settings');
    const settings = { generalSettings: { timezone: 'Asia/Makassar', language: 'id' },
      orgInfo: { schoolName: 'Pesantren Uji A' }, integrations: { smtpHost: 'synthetic.invalid' },
      publicPortal: { published: true, heroTitle: 'Judul Publik Uji', heroAccent: 'Uji', showContact: false },
      permissions: { Admin: { dashboard: true } } };
    await request(ordinaryAdmin, 403, 'PUT', { expectedUpdatedAt: null, settings });
    await request(superAdmin, 400, 'PUT', { settings });
    await request(superAdmin, 400, 'PUT', { expectedUpdatedAt: 'invalid', settings });
    await request(superAdmin, 400, 'PUT', { expectedUpdatedAt: null, settings: { generalSettings: { timezone: 'invalid' } } });
    const saved = await request(superAdmin, 200, 'PUT', { expectedUpdatedAt: null, settings });
    assert.equal(saved.settings.orgInfo.schoolName, 'Pesantren Uji A');
    assert.equal(typeof saved.updatedAt, 'string');
    const redacted = await request(ordinaryAdmin, 200);
    assert.ok(!('integrations' in redacted.settings) && !('permissions' in redacted.settings) && !('publicPortal' in redacted.settings), 'Admin read is redacted');
    const publicRead = await fetch(origin + '/api/public/portal?tenant=' + b);
    assert.equal(publicRead.status, 200);
    const publicData = await publicRead.json();
    assert.equal(publicData.content.heroTitle, 'Judul Publik Uji');
    assert.equal(publicData.branding.schoolName, 'Pesantren Uji A');
    assert.equal(publicData.contact, null);
    assert.deepEqual(Object.keys(publicData).sort(), ['branding', 'contact', 'content']);
    assert.ok(!JSON.stringify(publicData).includes('synthetic.invalid'), 'Public projection excludes integrations');
    await request(superAdmin, 400, 'PUT', { expectedUpdatedAt: saved.updatedAt,
      settings: { ...settings, publicPortal: { published: 'true' } } });
    assert.equal((await request(otherTenant, 200)).settings, null, 'Other tenant has no settings');
    const responses = await Promise.all(['Pesantren Uji B', 'Pesantren Uji C'].map(async schoolName => {
      const response = await fetch(origin + '/api/system/settings', { method: 'PUT', redirect: 'error',
        headers: { Authorization: 'Bearer ' + superAdmin.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedUpdatedAt: saved.updatedAt, settings: { ...settings, orgInfo: { schoolName } } }) });
      await response.body?.cancel();
      return response.status;
    }));
    assert.deepEqual(responses.sort(), [200, 409], 'Concurrent changes reject the stale version');
    const final = await request(superAdmin, 200);
    assert.notEqual(final.updatedAt, saved.updatedAt);
    const { publicPortal, ...legacySettings } = settings;
    const legacy = await request(superAdmin, 200, 'PUT', { expectedUpdatedAt: final.updatedAt, settings: legacySettings });
    assert.equal(legacy.settings.publicPortal.heroTitle, 'Judul Publik Uji', 'Older clients preserve published content');
    const unpublished = await request(superAdmin, 200, 'PUT', { expectedUpdatedAt: legacy.updatedAt,
      settings: { ...legacySettings, publicPortal: { ...legacy.settings.publicPortal, published: false } } });
    assert.equal(unpublished.settings.publicPortal.published, false);
    const emptyPortal = await fetch(origin + '/api/public/portal');
    assert.equal(emptyPortal.status, 200);
    assert.deepEqual(await emptyPortal.json(), { content: null }, 'Unpublished content is not public');
    const stored = await admin.from('tenant_settings').select('updated_by_user_id,settings').eq('tenant_id', a).single();
    assert.ok(!stored.error && stored.data.updated_by_user_id === superAdmin.uid, 'Settings actor persisted');
    const zone = await admin.from('tenants').select('time_zone').eq('id', a).single();
    assert.ok(!zone.error && zone.data.time_zone === 'Asia/Makassar', 'Tenant timezone persisted');
    assert.equal((await request(otherTenant, 200)).settings, null, 'Concurrent writes remain tenant scoped');
    console.log('Local SuperAdmin settings UAT passed: validation, redaction, concurrency and tenant isolation.');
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
  console.error('Local settings UAT failed: ' + String(error?.message || 'unknown').replace(/Bearer\s+\S+/gi, '[redacted]').slice(0, 200));
  process.exitCode = 1;
});
