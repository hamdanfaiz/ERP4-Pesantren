import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { assertSyntheticUatTarget, getSupabaseTestEnvironment } from './supabase-test-environment.mjs';
import { isolateSyntheticTenantFixture } from './synthetic-tenant-fixture.mjs';

const BUCKET = 'erp4-private-card-designs';
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const safeCode = error => String(error?.code || error?.name || 'unknown').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);

function crc32(input) {
  let crc = 0xffffffff;
  for (const byte of input) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(name, data) {
  const type = Buffer.from(name, 'ascii');
  const payload = Buffer.concat([type, data]);
  const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(payload));
  return Buffer.concat([size, payload, checksum]);
}

function cardArtwork(width = 160, height = 101, color = [24, 92, 70, 255]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6;
  const pixels = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    pixels[row] = 0;
    for (let x = 0; x < width; x++) {
      const offset = row + 1 + x * 4;
      for (let channel = 0; channel < 4; channel++) pixels[offset + channel] = color[channel];
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function defaultLayout() {
  const box = (x, y, width, height, size, visible = true) => ({ x, y, width, height, size, color: '#15352b', visible });
  return {
    institution: box(6, 5, 88, 12, 10), kind: box(6, 22, 70, 9, 8), name: box(6, 33, 70, 18, 13),
    number: box(6, 53, 65, 10, 9), detail: box(6, 66, 65, 12, 9), photo: box(78, 25, 17, 31, 9), qr: box(78, 61, 17, 27, 9),
  };
}

async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}

async function expectJson(response, status, label) {
  const body = await response.json().catch(() => null);
  assert.equal(response.status, status, `${label} (HTTP ${response.status}: ${body?.error || 'no response body'})`);
  assert.ok(body && typeof body === 'object', `${label} must return JSON.`);
  return body;
}

async function main() {
  const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment();
  assert.equal(target, 'local', 'Card design HTTP UAT is restricted to isolated local Supabase.');
  assertSyntheticUatTarget(target, url);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, options);
  const anon = createClient(url, anonKey, options);
  const tenantIds = [], userIds = [], storagePaths = new Set();
  let server;

  async function createTenant(label) {
    const id = randomUUID();
    const { error } = await admin.from('tenants').insert({ id, slug: `card-design-${id.slice(0, 12)}`, name: `UAT Kartu ${label}`, status: 'active' });
    if (error) throw new Error(`Synthetic card tenant creation failed (${safeCode(error)}).`);
    tenantIds.push(id);
    return id;
  }

  async function createAdmin(tenantId, label, modulePermissions = {}) {
    const email = `card-design-${label}-${randomUUID()}@example.test`;
    const password = `Card-Uat-${randomUUID()}-Aa1!`;
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error || !created.data.user) throw new Error(`Synthetic card account creation failed (${safeCode(created.error)}).`);
    const uid = created.data.user.id;
    userIds.push(uid);
    const { error } = await admin.from('profiles').insert({ user_id: uid, tenant_id: tenantId, email,
      display_name: `Admin Kartu ${label}`, username: `card-${label}-${uid.slice(0, 8)}`,
      role: 'admin', status: 'active', module_permissions: modulePermissions });
    if (error) throw new Error(`Synthetic card profile creation failed (${safeCode(error)}).`);
    const login = await anon.auth.signInWithPassword({ email, password });
    if (login.error || !login.data.session?.access_token) throw new Error('Synthetic card account could not sign in.');
    return { uid, token: login.data.session.access_token };
  }

  try {
    const tenantId = await createTenant('Utama');
    const foreignTenantId = await createTenant('Lintas Tenant');
    const manager = await createAdmin(tenantId, 'manajer');
    const limited = await createAdmin(tenantId, 'terbatas', {
      'master-data.action.manage-student-card-designs': false,
      'alumni.action.manage-card-designs': false,
      'cooperative.action.manage-wallet-card-designs': false,
    });
    const foreign = await createAdmin(foreignTenantId, 'tenant-asing');
    const port = await availablePort();
    const origin = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], { cwd: process.cwd(), windowsHide: true,
      stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'production',
        SUPABASE_URL: url, SUPABASE_SECRET_KEY: serviceKey, SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true', SUPABASE_ALUMNI_RUNTIME_ENABLED: 'true',
        SUPABASE_COOPERATIVE_RUNTIME_ENABLED: 'true' } });
    let ready = false;
    for (const deadline = Date.now() + 45000; Date.now() < deadline && server.exitCode === null;) {
      try {
        const response = await fetch(`${origin}/api/printable-cards/student/designs`);
        ready = response.status === 401;
        await response.body?.cancel();
      } catch { /* The isolated server is still starting. */ }
      if (ready) break;
      await sleep(250);
    }
    assert.ok(ready, 'Isolated card API server did not start.');

    const endpoint = (kind, suffix = 'designs') => `${origin}/api/printable-cards/${kind}/${suffix}`;
    const get = (kind, suffix, token) => fetch(endpoint(kind, suffix), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const upload = (kind, token, name, layout, bytes) => fetch(endpoint(kind), { method: 'POST', headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'image/png',
      'X-Card-Design-Metadata': encodeURIComponent(JSON.stringify({ name, layout })),
    }, body: bytes, redirect: 'error' });

    await expectJson(await get('student', 'designs', undefined), 401, 'Unauthenticated design list must be rejected');
    const limitedUpload = await upload('student', limited.token, 'Desain ditolak', defaultLayout(), cardArtwork());
    await expectJson(limitedUpload, 403, 'Student card design write requires granular permission');
    await expectJson(await upload('alumni', limited.token, 'Desain ditolak', defaultLayout(), cardArtwork()), 403,
      'Alumni card design write requires granular permission');
    await expectJson(await upload('wallet', limited.token, 'Desain ditolak', defaultLayout(), cardArtwork()), 403,
      'Wallet card design write requires granular permission');
    await expectJson(await upload('student', manager.token, 'Rasio tidak valid', defaultLayout(), cardArtwork(120, 120)), 400,
      'Non-card artwork ratio must be rejected');

    const bytes = cardArtwork();
    const hash = createHash('sha256').update(bytes).digest('hex');
    for (const kind of ['student', 'alumni', 'wallet']) {
      storagePaths.add(`${tenantId}/${kind}/${hash}.png`);
      const baseLayout = defaultLayout();
      const first = await expectJson(await upload(kind, manager.token, `Desain ${kind}`, baseLayout, bytes), 200,
        `${kind} design upload`);
      assert.equal(first.version, 1, `${kind} initial version`);
      assert.equal(first.artwork_hash, hash, `${kind} upload fingerprint`);

      const retry = await expectJson(await upload(kind, manager.token, `Desain ${kind}`, baseLayout, bytes), 200,
        `${kind} idempotent design retry`);
      assert.equal(retry.id, first.id, `${kind} same design retry keeps identity`);
      assert.equal(retry.version, 1, `${kind} same design retry does not create a version`);

      const nextLayout = structuredClone(baseLayout);
      nextLayout.detail.x = 8;
      const second = await expectJson(await upload(kind, manager.token, `Desain ${kind}`, nextLayout, bytes), 200,
        `${kind} changed layout creates a revision`);
      assert.notEqual(second.id, first.id, `${kind} new revision has its own immutable id`);
      assert.equal(second.version, 2, `${kind} changed layout increments version`);

      const listed = await expectJson(await get(kind, 'designs', manager.token), 200, `${kind} designs readback`);
      const matching = listed.designs.filter(row => row.name === `Desain ${kind}`).sort((a, b) => a.version - b.version);
      assert.deepEqual(matching.map(row => row.version), [1, 2], `${kind} versions remain readable`);
      assert.deepEqual(matching[0].layout, baseLayout, `${kind} prior layout remains immutable`);
      assert.deepEqual(matching[1].layout, nextLayout, `${kind} latest layout reads back`);

      const artworkResponse = await get(kind, `designs/${second.id}/artwork`, manager.token);
      assert.equal(artworkResponse.status, 200, `${kind} artwork readback`);
      assert.equal(artworkResponse.headers.get('content-type')?.split(';')[0], 'image/png', `${kind} artwork MIME type`);
      assert.deepEqual(Buffer.from(await artworkResponse.arrayBuffer()), bytes, `${kind} artwork bytes and fingerprint are preserved`);

      const foreignList = await expectJson(await get(kind, 'designs', foreign.token), 200, `${kind} foreign tenant list`);
      assert.equal(foreignList.designs.length, 0, `${kind} design list is tenant-scoped`);
      await expectJson(await get(kind, `designs/${second.id}/artwork`, foreign.token), 404,
        `${kind} foreign tenant cannot read artwork`);
    }

    const { data: bucket, error: bucketError } = await admin.storage.getBucket(BUCKET);
    assert.ok(!bucketError && bucket, 'Private card design bucket must exist.');
    assert.equal(bucket.public, false, 'Uploaded card artwork must stay private.');
    console.log('Printable card design HTTP UAT passed: three card kinds, granular write denial, upload/readback, immutable versions, private artwork, and tenant isolation.');
  } finally {
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([new Promise(resolve => server.once('exit', resolve)), sleep(5000)]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
    const cleanupErrors = [];
    if (storagePaths.size) {
      try {
        const { error } = await admin.storage.from(BUCKET).remove([...storagePaths]);
        if (error) throw error;
      } catch (error) { cleanupErrors.push(`storage_${safeCode(error)}`); }
    }
    try { await isolateSyntheticTenantFixture(admin, { tenantIds, userIds }); }
    catch (error) { cleanupErrors.push(`fixture_${safeCode(error)}`); }
    if (cleanupErrors.length) {
      console.error(`Synthetic printable-card fixture cleanup incomplete (${cleanupErrors.join(', ')}).`);
      process.exitCode = 1;
    } else if (tenantIds.length) {
      console.log(`Synthetic ${target} card tenants are suspended; Auth users are banned.`);
    }
  }
}

main().catch(error => {
  const detail = error instanceof assert.AssertionError ? error.message : safeCode(error);
  console.error(`Printable card design HTTP UAT failed (${detail}).`);
  process.exitCode = 1;
});
