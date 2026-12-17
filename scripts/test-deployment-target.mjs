import assert from 'node:assert/strict';
import { fingerprintScope } from './build-source-fingerprint.mjs';
import { validateBuildInfo, validatePublicConfig, verifyDeployment } from './verify-deployment-target.mjs';

const expected = 'https://vqemuyzveuirlkvdggjd.supabase.co';
const config = {
  VITE_SUPABASE_URL: expected,
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  VITE_SUPABASE_TAHFIDZ_RUNTIME_ENABLED: 'true',
};
assert.equal(validatePublicConfig(config, expected).publicConfigKeys, 3);
assert.throws(() => validatePublicConfig({ ...config, VITE_SUPABASE_URL: 'https://ptsasgdvgrbdtgyqieie.supabase.co' }, expected), /berbeda/);
assert.throws(() => validatePublicConfig({ ...config, VITE_SUPABASE_SECRET_KEY: 'hidden' }, expected), /dirahasiakan/);
assert.throws(() => validatePublicConfig({ ...config, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test' }, expected), /dirahasiakan/);
const jwt = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.sig';
assert.throws(() => validatePublicConfig({ ...config, VITE_SUPABASE_PUBLISHABLE_KEY: jwt }, expected), /dirahasiakan/);
assert.throws(() => validatePublicConfig({ ...config, VITE_SUPABASE_PUBLISHABLE_KEY: '' }, expected), /belum valid/);
assert.throws(() => validatePublicConfig(config, 'https://user:pass@example.com'), /tanpa kredensial/);
const fetchFor = (ready = 'ready') => async (url, options) => {
  assert.equal(options.method, 'GET');
  assert.equal(options.redirect, 'error');
  const body = url.endsWith('/health/live') ? { status: 'live' }
    : url.endsWith('/health/ready') ? { status: ready } : config;
  return { ok: true, json: async () => body };
};
assert.equal((await verifyDeployment({
  baseUrl: 'http://127.0.0.1:3000', expectedSupabaseUrl: expected, fetchImpl: fetchFor(),
})).status, 'passed');
await assert.rejects(() => verifyDeployment({
  baseUrl: 'https://example.com', expectedSupabaseUrl: expected, fetchImpl: fetchFor('unavailable'),
}), /kesiapan/);
await assert.rejects(() => verifyDeployment({
  baseUrl: 'http://example.com', expectedSupabaseUrl: expected, fetchImpl: fetchFor(),
}), /HTTPS/);
await assert.rejects(() => verifyDeployment({
  baseUrl: 'https://example.com', expectedSupabaseUrl: expected,
  fetchImpl: async () => ({ ok: false, status: 503 }),
}), /HTTP 503/);
console.log('Pemeriksaan target deployment, kesiapan, dan kerahasiaan konfigurasi publik lulus.');

const sha = 'a'.repeat(64);
const buildInfo = { scope: fingerprintScope, sourceSha256: sha };
validateBuildInfo(buildInfo, sha);
assert.throws(() => validateBuildInfo(buildInfo, 'b'.repeat(64)), /berbeda/);
assert.throws(() => validateBuildInfo(buildInfo, 'invalid'), /SHA-256/);
const withBuild = async (url, options) => url.endsWith('/build-info.json')
  ? { ok: true, json: async () => buildInfo } : fetchFor()(url, options);
assert.equal((await verifyDeployment({ baseUrl: 'https://example.com', expectedSupabaseUrl: expected,
  expectedSourceSha256: sha, fetchImpl: withBuild })).status, 'passed');
await assert.rejects(() => verifyDeployment({ baseUrl: 'https://example.com', expectedSupabaseUrl: expected,
  expectedSourceSha256: 'b'.repeat(64), fetchImpl: withBuild }), /berbeda/);
