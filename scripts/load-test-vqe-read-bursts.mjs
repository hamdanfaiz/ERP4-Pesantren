import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeSourceFingerprint, fingerprintScope } from './build-source-fingerprint.mjs';
import { createVqeFixture, startApp, stopApp, percentile } from './load-test-erp4.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const burstLevels = Object.freeze([2, 5, 10]);
export const wavesPerBurstLevel = 3;

export function assertBurstTarget(env, args = []) {
  let url;
  try { url = new URL(env.SUPABASE_URL); } catch { throw new Error('URL staging tidak valid.'); }
  if (args.length || env.ERP4_SUPABASE_TEST_TARGET !== 'staging'
      || env.ERP4_ALLOW_STAGING_MUTATIONS !== 'true'
      || env.SUPABASE_PROJECT_REF !== 'vqemuyzveuirlkvdggjd'
      || url.protocol !== 'https:' || url.hostname !== 'vqemuyzveuirlkvdggjd.supabase.co'
      || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Uji serentak hanya tersedia untuk VQE staging dengan izin eksplisit dan tanpa argumen.');
  }
}

export function assertBurstBuild(info, expected) {
  if (info?.scope !== fingerprintScope || info?.sourceSha256 !== expected) {
    throw new Error('Build berbeda dari sumber. Jalankan npm run build terlebih dahulu.');
  }
}

async function readRequest(origin, token, route, fetchRequest) {
  const start = performance.now();
  try {
    const response = await fetchRequest(origin + route, {
      headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    const body = await response.json().catch(() => null);
    return { status: response.status, retryAfter: response.headers?.get('retry-after'),
      code: body?.code, ms: performance.now() - start };
  } catch {
    return { status: 0, ms: performance.now() - start };
  }
}

// Each request in a wave uses a different synthetic account. The client-side
// peak includes network time and does not imply that many server handlers ran.
export async function runReadBursts(origin, tokens, fetchRequest = fetch) {
  if (tokens.length < burstLevels.at(-1) || new Set(tokens).size !== tokens.length) {
    throw new Error('Diperlukan sepuluh sesi sintetis yang berbeda.');
  }
  const results = [];
  for (const concurrency of burstLevels) {
    const timings = [], statuses = {};
    let active = 0, peak = 0, failed = 0;
    for (let wave = 0; wave < wavesPerBurstLevel; wave++) {
      await Promise.all(Array.from({ length: concurrency }, async (_, index) => {
        const route = (index + wave) % 4 === 0 ? '/api/master-data/structures' : '/api/auth/profile';
        active++; peak = Math.max(peak, active);
        const result = await readRequest(origin, tokens[index], route, fetchRequest);
        active--; timings.push(result.ms);
        statuses[result.status] = (statuses[result.status] || 0) + 1;
        if (result.status !== 200) failed++;
      }));
      if (failed) break;
    }
    results.push({ concurrentAccounts: concurrency, peakClientInFlight: peak, requests: timings.length,
      failures: failed, statuses, latencyMs: {
        p50: +percentile(timings, .5).toFixed(1), p95: +percentile(timings, .95).toFixed(1),
        p99: +percentile(timings, .99).toFixed(1),
      } });
    if (failed) throw new Error('Baca serentak gagal pada tingkat ' + concurrency + ' (' + JSON.stringify(statuses) + ').');
  }
  return results;
}

export async function runReadOverload(origin, tokens, fetchRequest = fetch) {
  if (tokens.length < 2) throw new Error('Diperlukan sedikitnya dua sesi sintetis.');
  const attempts = await Promise.all(tokens.map(token =>
    readRequest(origin, token, '/api/master-data/structures', fetchRequest)));
  const accepted = attempts.filter(r => r.status === 200);
  const rejected = attempts.filter(r => r.status === 503 && r.code === 'SERVER_BUSY' && r.retryAfter === '1');
  if (!accepted.length || !rejected.length || accepted.length + rejected.length !== attempts.length) {
    throw new Error('Pembatas baca tidak menghasilkan penerimaan dan penolakan yang diharapkan.');
  }
  const recovery = await readRequest(origin, tokens[0], '/api/master-data/structures', fetchRequest);
  if (recovery.status !== 200) throw new Error('Layanan baca tidak pulih setelah gelombang.');
  return { limit: 1, attempted: attempts.length, accepted: accepted.length, rejected: rejected.length, recoveryStatus: 200 };
}

async function main() {
  // Load the ignored environment through dotenv before checking the target.
  await import('./supabase-test-environment.mjs');
  assertBurstTarget(process.env, process.argv.slice(2));
  assertBurstBuild(JSON.parse(readFileSync(path.join(root, 'dist/build-info.json'), 'utf8')), computeSourceFingerprint(root));
  let backend, app, report, overload, isolation;
  try {
    backend = await createVqeFixture(burstLevels.at(-1));
    app = await startApp(backend);
    const baseline = await app.sample(), offset = app.samples.length, started = Date.now();
    const levels = await runReadBursts(app.origin, backend.tokens);
    const end = await app.sample(), samples = [baseline, ...app.samples.slice(offset), end];
    report = { levels, elapsedSeconds: +((Date.now() - started) / 1000).toFixed(2),
      serverMemoryMiB: {
        baselineRss: +(baseline.rss / 1048576).toFixed(1),
        peakRss: +(Math.max(...samples.map(s => s.rss)) / 1048576).toFixed(1),
        peakHeap: +(Math.max(...samples.map(s => s.heapUsed)) / 1048576).toFixed(1),
      } };
    await stopApp(app.child); app = undefined;
    app = await startApp(backend, { readConcurrencyLimit: 1 });
    overload = await runReadOverload(app.origin, backend.tokens);
  } finally {
    try { await stopApp(app?.child); }
    finally { if (backend?.cleanup) isolation = await backend.cleanup(); }
  }
  console.log(JSON.stringify({ target: 'vqe-local', identities: burstLevels.at(-1), wavesPerBurstLevel,
    workload: 'mixed profile and master-data reads, distinct sessions per wave', isolation, overload, ...report }, null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => {
    const message = String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]').slice(0, 200);
    console.error('Uji baca serentak VQE gagal: ' + message); process.exitCode = 1;
  });
}
