import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeSourceFingerprint } from './build-source-fingerprint.mjs';
import { createVqeMultiTenantFixture } from './lib/vqe-multitenant-fixture.mjs';
import { assertBurstTarget, assertBurstBuild, runReadBursts } from './load-test-vqe-read-bursts.mjs';
import { startApp, stopApp, percentile } from './load-test-erp4.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const tenantCount = 5;
export const accountsPerTenant = 2;

async function request(origin, token, route, body, fetchRequest) {
  const started = performance.now();
  try {
    const response = await fetchRequest(origin + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    return { status: response.status, data: await response.json().catch(() => null), ms: performance.now() - started };
  } catch {
    return { status: 0, data: null, ms: performance.now() - started };
  }
}

function validateTenants(tenants) {
  if (!Array.isArray(tenants) || tenants.length < 2
    || tenants.some(t => !Array.isArray(t.tokens) || !t.tokens.length)
    || new Set(tenants.flatMap(t => t.tokens)).size !== tenants.flatMap(t => t.tokens).length) {
    throw new Error('Diperlukan beberapa tenant dan sesi yang berbeda.');
  }
}

export function interleaveTokens(tenants) {
  validateTenants(tenants);
  return Array.from({ length: Math.max(...tenants.map(t => t.tokens.length)) }, (_, i) =>
    tenants.flatMap(t => t.tokens[i] ? [t.tokens[i]] : [])).flat();
}

export async function seedTenantStructures(origin, tenants, fetchRequest = fetch) {
  validateTenants(tenants);
  const prefix = 'Uji Isolasi ' + randomUUID().slice(0, 8) + ' ';
  const pending = tenants.flatMap((tenant, tenantIndex) => tenant.tokens.map(async (token, userIndex) => {
    const name = prefix + tenantIndex + '-' + userIndex;
    const result = await request(origin, token, '/api/master-data/structures/Gedung',
      { record: { name, status: 'Active' } }, fetchRequest);
    return { tenantIndex, name, id: result.data?.record?.id, status: result.status, ms: result.ms };
  }));
  const records = await Promise.all(pending);
  if (records.some(r => r.status !== 201 || !r.id)
    || new Set(records.map(r => r.tenantIndex + ':' + String(r.id))).size !== records.length) {
    throw new Error('Penyimpanan gedung uji gagal atau ID tidak unik dalam tenant.');
  }
  return records;
}

export async function verifyTenantStructures(origin, tenants, records, fetchRequest = fetch) {
  validateTenants(tenants);
  if (!Array.isArray(records) || !records.length) throw new Error('Catatan uji tidak tersedia.');
  const results = await Promise.all(tenants.flatMap((tenant, tenantIndex) => tenant.tokens.map(async token => {
    const result = await request(origin, token, '/api/master-data/structures', undefined, fetchRequest);
    if (result.status !== 200 || !Array.isArray(result.data?.records)) throw new Error('Baca ulang gedung uji gagal.');
    const actual = new Map(result.data.records.map(r => [String(r.id), r.name]));
    const own = records.filter(record => record.tenantIndex === tenantIndex);
    // Business IDs are unique within a tenant and can repeat across tenants.
    if (actual.size !== result.data.records.length || actual.size !== own.length
      || own.some(record => actual.get(String(record.id)) !== record.name)) {
      throw new Error('Isolasi data lintas tenant gagal.');
    }
    return result.ms;
  })));
  return { verifiedSessions: results.length, latencyP95Ms: +percentile(results, .95).toFixed(1) };
}

async function main() {
  await import('./supabase-test-environment.mjs');
  assertBurstTarget(process.env, process.argv.slice(2));
  assertBurstBuild(JSON.parse(readFileSync(path.join(root, 'dist/build-info.json'), 'utf8')), computeSourceFingerprint(root));
  let backend, app, report, isolation;
  let phase = 'fixture';
  try {
    backend = await createVqeMultiTenantFixture(tenantCount, accountsPerTenant);
    phase = 'server';
    app = await startApp(backend);
    const baseline = await app.sample(), offset = app.samples.length, started = Date.now();
    phase = 'seed';
    const records = await seedTenantStructures(app.origin, backend.tenants);
    phase = 'before';
    const before = await verifyTenantStructures(app.origin, backend.tenants, records);
    phase = 'load';
    const levels = await runReadBursts(app.origin, interleaveTokens(backend.tenants));
    phase = 'after';
    const after = await verifyTenantStructures(app.origin, backend.tenants, records);
    const end = await app.sample(), samples = [baseline, ...app.samples.slice(offset), end];
    report = { tenants: tenantCount, accounts: tenantCount * accountsPerTenant, recordsWritten: records.length,
      isolationBefore: before, isolationAfter: after, levels, elapsedSeconds: +((Date.now() - started) / 1000).toFixed(2),
      serverMemoryMiB: { baselineRss: +(baseline.rss / 1048576).toFixed(1),
        peakRss: +(Math.max(...samples.map(s => s.rss)) / 1048576).toFixed(1),
        peakHeap: +(Math.max(...samples.map(s => s.heapUsed)) / 1048576).toFixed(1) } };
  } catch {
    const error = new Error('Uji gagal pada tahap ' + phase + '.');
    error.safeStage = phase;
    throw error;
  } finally {
    try { await stopApp(app?.child); }
    finally { if (backend?.cleanup) isolation = await backend.cleanup(); }
  }
  console.log(JSON.stringify({ target: 'vqe-local', fixtureIsolation: isolation, ...report }, null, 2));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => {
    const stage = ['fixture','server','seed','before','load','after'].includes(error?.safeStage) ? error.safeStage : 'configuration-or-cleanup';
    console.error('Uji VQE lintas tenant gagal pada tahap ' + stage + '. Periksa isolasi fixture.');
    process.exitCode = 1;
  });
}
