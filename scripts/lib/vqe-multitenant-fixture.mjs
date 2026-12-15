import { randomUUID } from 'node:crypto';
import { assertBurstTarget } from '../load-test-vqe-read-bursts.mjs';
import { isolateSyntheticTenantFixture } from '../synthetic-tenant-fixture.mjs';

// The caller also validates the target. Keep the write guard at the fixture
// boundary so importing this module cannot accidentally target Production.
export async function createVqeMultiTenantFixture(tenantCount, accountsPerTenant) {
  assertBurstTarget(process.env);
  if (tenantCount !== 5 || accountsPerTenant !== 2) throw new Error('Ukuran fixture tidak diizinkan.');
  const { getSupabaseTestEnvironment } = await import('../supabase-test-environment.mjs');
  const { createClient } = await import('@supabase/supabase-js');
  const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
  if (target !== 'staging') throw new Error('Target harus VQE.');
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, options);
  const tenantIds = [], profileIds = [], userIds = [], tenants = [];
  async function cleanup() {
    // A user may have been created before profile insertion failed. Ban those
    // orphaned users too, and report any isolation failure to the caller.
    let failure, isolated;
    try { isolated = await isolateSyntheticTenantFixture(admin, { tenantIds, userIds: profileIds }); }
    catch (error) { failure = error; }
    for (const id of userIds.filter(id => !profileIds.includes(id))) {
      try {
        const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: '876600h' });
        if (error) throw error;
      } catch { failure ??= new Error('Isolasi akun sintetis tidak lengkap.'); }
    }
    if (failure) throw failure;
    return { ...isolated, authUsersBanned: userIds.length };
  }
  try {
    for (let i = 0; i < tenantCount; i++) {
      const id = randomUUID();
      const created = await admin.from('tenants').insert({
        id, slug: 'isolation-uat-' + id.slice(0, 12), name: 'Uji Isolasi Sintetis ' + (i + 1), status: 'active',
      });
      if (created.error) throw new Error('Pembuatan tenant sintetis gagal.');
      tenantIds.push(id);
      const tenant = { id, tokens: [] };
      tenants.push(tenant);
      for (let j = 0; j < accountsPerTenant; j++) {
        const email = 'isolation-uat-' + randomUUID() + '@example.test';
        const password = 'Uat-' + randomUUID() + '-Aa1!';
        const createdUser = await admin.auth.admin.createUser({ email, password, email_confirm: true });
        if (createdUser.error || !createdUser.data.user) throw new Error('Pembuatan akun sintetis gagal.');
        const uid = createdUser.data.user.id;
        userIds.push(uid);
        const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: id, email,
          display_name: 'Admin Uji Isolasi ' + (j + 1), role: 'admin', status: 'active', module_permissions: {} });
        if (profile.error) throw new Error('Pembuatan profil sintetis gagal.');
        profileIds.push(uid);
        const signed = await createClient(url, anonKey, options).auth.signInWithPassword({ email, password });
        if (signed.error || !signed.data.session?.access_token) throw new Error('Login sintetis gagal.');
        tenant.tokens.push(signed.data.session.access_token);
      }
    }
    return { url, key: serviceKey, anonKey, tenants, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
