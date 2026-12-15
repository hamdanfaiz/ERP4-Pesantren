import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { computeSourceFingerprint, fingerprintScope } from './build-source-fingerprint.mjs';
import { createVqeFixture, startApp, stopApp, percentile } from './load-test-erp4.mjs';

export const writeLevels = Object.freeze([2, 4, 8]);
export const wavesPerLevel = 2;

export function assertWriteLoadTarget(env, args = []) {
  if (args.length || env.ERP4_SUPABASE_TEST_TARGET !== 'staging'
      || env.ERP4_ALLOW_STAGING_MUTATIONS !== 'true'
      || env.SUPABASE_PROJECT_REF !== 'vqemuyzveuirlkvdggjd') {
    throw new Error('Uji tulis hanya tersedia untuk VQE staging dengan izin eksplisit dan tanpa argumen.');
  }
  let url;
  try { url = new URL(env.SUPABASE_URL); } catch { throw new Error('URL staging tidak valid.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'vqemuyzveuirlkvdggjd.supabase.co'
      || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('URL staging harus tepat menunjuk ke VQE.');
  }
}

export function assertBuildMatches(info, expected) {
  if (info?.scope !== fingerprintScope || info?.sourceSha256 !== expected) {
    throw new Error('Build lokal berbeda dari sumber. Jalankan npm run build terlebih dahulu.');
  }
}

export async function runWriteLevels(origin, tokens, fetchRequest = fetch) {
  if (!tokens.length) throw new Error('Akun uji tidak tersedia.');
  const runId = randomUUID().slice(0, 8);
  const saved = new Map(), results = [];
  let active = 0, peak = 0;
  async function request(path, token, body) {
    active++; peak = Math.max(peak, active);
    const started = performance.now();
    try {
      const response = await fetchRequest(origin + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error', signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => null);
      return { status: response.status, data, ms: performance.now() - started };
    } catch {
      return { status: 0, data: null, ms: performance.now() - started };
    } finally { active--; }
  }
  for (const concurrency of writeLevels) {
    const latency = { write: [], read: [] }, statuses = { write: {}, read: {} };
    peak = 0;
    let failed = 0;
    for (let wave = 0; wave < wavesPerLevel; wave++) {
      const batch = Array.from({ length: concurrency }, (_, index) => {
        const token = tokens[index % tokens.length];
        const name = 'Uji Beban ' + runId + ' ' + concurrency + '-' + wave + '-' + index;
        return { token, name };
      });
      // Reads run alongside each write to exercise mixed access.
      const responses = await Promise.all(batch.map(async ({ token, name }) => {
        const [write, read] = await Promise.all([
          request('/api/master-data/structures/Gedung', token, { record: { name, status: 'Active' } }),
          request('/api/master-data/structures', token),
        ]);
        return { name, write, read };
      }));
      for (const { name, write, read } of responses) {
        for (const [kind, response] of [['write', write], ['read', read]]) {
          latency[kind].push(response.ms);
          statuses[kind][response.status] = (statuses[kind][response.status] || 0) + 1;
        }
        const id = write.data?.record?.id;
        if (write.status !== 201 || !id || saved.has(String(id))) failed++;
        else saved.set(String(id), name);
        if (read.status !== 200 || !Array.isArray(read.data?.records)) failed++;
      }
      if (failed) break;
    }
    results.push({ concurrentWrites: concurrency, peakHttpInFlight: peak, failures: failed, statuses,
      latencyMs: Object.fromEntries(Object.entries(latency).map(([kind, values]) =>
        [kind, { p50: +percentile(values, .5).toFixed(1), p95: +percentile(values, .95).toFixed(1) }])) });
    if (failed) throw new Error('Permintaan campuran gagal pada tingkat ' + concurrency + ' (' + JSON.stringify(statuses) + ').');
  }
  const finalRead = await request('/api/master-data/structures', tokens[0]);
  if (finalRead.status !== 200 || !Array.isArray(finalRead.data?.records)) throw new Error('Baca ulang akhir gagal.');
  const found = new Map(finalRead.data.records.map((record) => [String(record.id), record.name]));
  for (const [id, name] of saved) if (found.get(id) !== name) throw new Error('Hasil tulis tidak terbaca kembali.');
  const expected = writeLevels.reduce((a, b) => a + b, 0) * wavesPerLevel;
  if (saved.size !== expected) throw new Error('ID hasil tulis tidak unik atau tidak lengkap.');
  return { verifiedRecords: saved.size, results };
}

export async function runWriteOverload(origin, token, fetchRequest = fetch) {
  const prefix = 'Uji Batas ' + randomUUID().slice(0, 8) + ' ';
  const attempts = await Promise.all(Array.from({ length: 8 }, async (_, index) => {
    const name = prefix + index;
    const response = await fetchRequest(origin + '/api/master-data/structures/Gedung', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ record: { name, status: 'Active' } }), redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    return { name, status: response.status, retryAfter: response.headers.get('retry-after'), data: await response.json() };
  }).map((attempt) => attempt.catch(() => ({ status: 0 }))));
  const accepted = attempts.filter((a) => a.status === 201);
  const rejected = attempts.filter((a) => a.status === 503 && a.data?.code === 'SERVER_BUSY' && a.retryAfter === '1');
  if (!accepted.length || !rejected.length || accepted.length + rejected.length !== attempts.length) {
    throw new Error('Batas tulis tidak menghasilkan penerimaan dan penolakan sibuk yang diharapkan.');
  }
  const read = await fetchRequest(origin + '/api/master-data/structures', {
    headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  const data = await read.json();
  if (read.status !== 200 || !Array.isArray(data?.records)) throw new Error('Baca ulang uji batas gagal.');
  const names = new Set(data.records.map((r) => r.name));
  if (accepted.some((a) => !names.has(a.name)) || rejected.some((a) => names.has(a.name))) {
    throw new Error('Hasil simpan pada uji batas tidak sesuai respons.');
  }
  return { limit: 1, attempted: attempts.length, accepted: accepted.length, rejected: rejected.length };
}

async function main() {
  assertWriteLoadTarget(process.env, process.argv.slice(2));
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const info = JSON.parse(readFileSync(path.join(root, 'dist', 'build-info.json'), 'utf8'));
  assertBuildMatches(info, computeSourceFingerprint(root));
  let backend, app, report, failure, isolation, overload;
  try {
    backend = await createVqeFixture(4);
    app = await startApp(backend);
    const baseline = await app.sample(), offset = app.samples.length, started = Date.now();
    report = await runWriteLevels(app.origin, backend.tokens);
    const end = await app.sample(), samples = [baseline, ...app.samples.slice(offset), end];
    report.serverMemoryMiB = {
      baselineRss: +(baseline.rss / 1048576).toFixed(1),
      peakRss: +(Math.max(...samples.map(s => s.rss)) / 1048576).toFixed(1),
      peakHeap: +(Math.max(...samples.map(s => s.heapUsed)) / 1048576).toFixed(1),
    };
    report.elapsedSeconds = +((Date.now() - started) / 1000).toFixed(2);
    await stopApp(app.child);
    app = undefined;
    app = await startApp(backend, { writeConcurrencyLimit: 1 });
    overload = await runWriteOverload(app.origin, backend.tokens[0]);
  } catch (error) { failure = error; }
  finally {
    try { await stopApp(app?.child); }
    finally { if (backend?.cleanup) isolation = await backend.cleanup(); }
  }
  if (failure) throw failure;
  console.log(JSON.stringify({ target: 'vqe-local', identities: 4, wavesPerLevel,
    workload: 'simultaneous building creation and structure reads', isolation, overload, ...report }, null, 2));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => {
    const message = String(error?.message || 'unknown').replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[redacted]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]').slice(0, 180);
    console.error('Uji tulis VQE gagal: ' + message); process.exitCode = 1;
  });
}
