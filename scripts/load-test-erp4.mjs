import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hostedOrigin = 'https://lightgreen-jay-425688.hostingersite.com';
const tenantId = '00000000-0000-4000-8000-000000000001';
const userId = '00000000-0000-4000-8000-000000000002';
const mockToken = 'erp4-synthetic-load';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
}

export function parseLoadOptions(args) {
  const { values } = parseArgs({ args, options: {
    target: { type: 'string', default: 'mock' },
    users: { type: 'string' }, identities: { type: 'string', default: '1' },
    rps: { type: 'string' }, inflight: { type: 'string' },
    seconds: { type: 'string', default: '10' }, 'think-ms': { type: 'string', default: '500' },
    records: { type: 'string', default: '250' }, 'backend-delay-ms': { type: 'string', default: '5' },
  } });
  const target = values.target;
  const targetLimits = {
    mock: { users: 2000, rps: 1000, inflight: 200, defaultRps: 100, defaultInflight: 50 },
    'vqe-local': { users: 100, rps: 10, inflight: 20, defaultRps: 2, defaultInflight: 3 },
    'vqe-hosted': { users: 20, rps: 2, inflight: 5, defaultRps: 1, defaultInflight: 2 },
  };
  const limits = Object.hasOwn(targetLimits, target) ? targetLimits[target] : null;
  if (!limits) throw new Error('Target harus mock, vqe-local, atau vqe-hosted.');
  const integer = (value, name, min, max) => {
    if (!/^\d+$/.test(String(value))) throw new Error(name + ' harus bilangan bulat.');
    const result = Number(value);
    if (result < min || result > max) throw new Error(name + ' harus ' + min + '–' + max + '.');
    return result;
  };
  const defaultUsers = target === 'mock' ? '10,50,100' : target === 'vqe-local' ? '1,5,10' : '1,3,5';
  const users = (values.users ?? defaultUsers).split(',').map(value => integer(value.trim(), 'users', 1, limits.users));
  if (users.length > 8 || users.some((n, i) => i && n <= users[i - 1])) {
    throw new Error('Maksimal delapan tingkat users yang meningkat.');
  }
  const identities = integer(values.identities, 'identities', 1, target === 'mock' ? 1 : target === 'vqe-hosted' ? 5 : 10);
  return {
    target, users, identities, rps: integer(values.rps ?? limits.defaultRps, 'rps', 1, limits.rps),
    inflight: integer(values.inflight ?? limits.defaultInflight, 'inflight', 1, limits.inflight),
    seconds: integer(values.seconds, 'seconds', 2, 60),
    thinkMs: integer(values['think-ms'], 'think-ms', 0, 10000),
    records: integer(values.records, 'records', 0, 10000),
    backendDelayMs: integer(values['backend-delay-ms'], 'backend-delay-ms', 0, 1000),
  };
}

async function listen(server) {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return server.address().port;
}
async function close(server) {
  if (!server) return;
  server.closeAllConnections?.();
  await new Promise(resolve => server.close(resolve));
}
function uuidAt(n) {
  return '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
}

async function startMock(options) {
  const tenant = { id: tenantId, name: 'Pesantren Uji Sintetis', tenant_type: 'pesantren',
    status: 'active', time_zone: 'Asia/Jakarta' };
  const profile = { user_id: userId, tenant_id: tenantId, email: 'load@example.test',
    display_name: 'Admin Uji', username: 'admin-uji', role: 'admin', status: 'active',
    module_permissions: {}, tenants: tenant };
  const records = Array.from({ length: options.records }, (_, i) => ({
    tenant_id: tenantId, id: uuidAt(i + 100), category: 'Gedung', name: 'Gedung Uji ' + (i + 1),
    status: 'Active', occupied: 0, attributes: {},
  }));
  const bodies = {
    user: JSON.stringify({ id: userId, email: 'load@example.test', role: 'authenticated' }),
    profiles: JSON.stringify([profile]), tenants: JSON.stringify([tenant]),
    master_data_records: JSON.stringify(records),
  };
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    let body;
    if (pathname === '/auth/v1/user' && req.headers.authorization === 'Bearer ' + mockToken) body = bodies.user;
    else if (pathname === '/rest/v1/master_data_records') {
      const query = new URL(req.url, 'http://127.0.0.1').searchParams;
      const offset = Math.max(0, Number(query.get('offset') || 0));
      const limit = Math.max(0, Math.min(1000, Number(query.get('limit') || 1000)));
      body = JSON.stringify(records.slice(offset, offset + limit));
    } else if (pathname.startsWith('/rest/v1/')) body = bodies[pathname.slice('/rest/v1/'.length)];
    if (!body || req.method !== 'GET') { res.writeHead(404).end('{}'); return; }
    if (options.backendDelayMs) await sleep(options.backendDelayMs);
    res.writeHead(200, { 'content-type': 'application/json' }).end(body);
  });
  const port = await listen(server);
  return { server, url: 'http://127.0.0.1:' + port, key: 'sb_secret_synthetic_load', anonKey: 'sb_publishable_synthetic_load',
    token: mockToken };
}

export async function createVqeFixture(identities) {
  const { getSupabaseTestEnvironment } = await import('./supabase-test-environment.mjs');
  const { createClient } = await import('@supabase/supabase-js');
  const { isolateSyntheticTenantFixture } = await import('./synthetic-tenant-fixture.mjs');
  const { url, anonKey, serviceKey, target } = getSupabaseTestEnvironment({ allowStagingWrites: true });
  if (target !== 'staging') throw new Error('Uji VQE memerlukan target staging.');
  const authOptions = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, authOptions);
  const tenantIds = [], userIds = [];
  const cleanup = () => isolateSyntheticTenantFixture(admin, { tenantIds, userIds });
  try {
    const id = randomUUID();
    const createdTenant = await admin.from('tenants').insert({
      id, slug: 'load-uat-' + id.slice(0, 12), name: 'Uji Beban Sintetis', status: 'active',
    });
    if (createdTenant.error) throw new Error('Pembuatan tenant sintetis gagal.');
    tenantIds.push(id);
    const tokens = [];
    for (let index = 0; index < identities; index++) {
      const email = 'load-uat-' + randomUUID() + '@example.test';
      const password = 'Load-' + randomUUID() + '-Aa1!';
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error('Pembuatan akun sintetis gagal.');
      const uid = created.data.user.id;
      userIds.push(uid);
      const profile = await admin.from('profiles').insert({ user_id: uid, tenant_id: id, email,
        display_name: 'Admin Uji Beban ' + (index + 1), role: 'admin', status: 'active', module_permissions: {} });
      if (profile.error) throw new Error('Pembuatan profil sintetis gagal.');
      const signed = await createClient(url, anonKey, authOptions).auth.signInWithPassword({ email, password });
      if (signed.error || !signed.data.session?.access_token) throw new Error('Login sintetis gagal.');
      tokens.push(signed.data.session.access_token);
    }
    return { url, key: serviceKey, anonKey, tokens, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function startApp(backend, { writeConcurrencyLimit, readConcurrencyLimit } = {}) {
  if (readConcurrencyLimit !== undefined && (!Number.isSafeInteger(readConcurrencyLimit) || readConcurrencyLimit < 1 || readConcurrencyLimit > 256)) {
    throw new Error("Batas baca pengujian tidak valid.");
  }
  if (writeConcurrencyLimit !== undefined && (!Number.isSafeInteger(writeConcurrencyLimit) || writeConcurrencyLimit < 1 || writeConcurrencyLimit > 128)) {
    throw new Error("Batas tulis pengujian tidak valid.");
  }
  const reservation = createServer();
  const port = await listen(reservation);
  await close(reservation);
  const env = Object.fromEntries(['PATH', 'Path', 'HOME', 'TEMP', 'TMP', 'TMPDIR', 'SystemRoot', 'SYSTEMROOT', 'WINDIR']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]));
  Object.assign(env, { NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
    SUPABASE_URL: backend.url, SUPABASE_SECRET_KEY: backend.key,
    VITE_SUPABASE_URL: backend.url, VITE_SUPABASE_PUBLISHABLE_KEY: backend.anonKey,
    SUPABASE_MASTER_DATA_RUNTIME_ENABLED: 'true',
    ...(writeConcurrencyLimit === undefined ? {} : { ERP4_WRITE_CONCURRENCY_LIMIT: String(writeConcurrencyLimit) }),
    ...(readConcurrencyLimit === undefined ? {} : { ERP4_READ_CONCURRENCY_LIMIT: String(readConcurrencyLimit) }) });
  const child = fork(path.join(root, 'dist', 'server.cjs'), [], {
    cwd: root, env, execArgv: ['--require', path.join(root, 'scripts', 'load-test-memory-probe.cjs')],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true,
  });
  let latest = null;
  const samples = [];
  child.on('message', message => {
    if (message?.type === 'erp4-load-sample') { latest = message; samples.push(message); }
  });
  const sample = async () => {
    const previous = latest;
    if (child.connected) child.send('erp4-sample');
    for (let i = 0; i < 100 && latest === previous && child.exitCode === null; i++) await sleep(10);
    if (!latest || latest === previous) throw new Error('Pengukur memori server tidak merespons.');
    return latest;
  };
  const origin = 'http://127.0.0.1:' + port;
  try {
    for (let i = 0; i < 200 && child.exitCode === null; i++) {
      try {
        const response = await fetch(origin + '/health/live', { signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        if (response.ok) { await sample(); return { child, origin, sample, samples }; }
      } catch {}
      await sleep(100);
    }
    throw new Error('Server build lokal tidak siap. Jalankan npm run build.');
  } catch (error) { child.kill(); throw error; }
}

export async function stopApp(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([new Promise(resolve => child.once('exit', resolve)), sleep(3000)]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function runLevel(options, users, origin, tokens, app) {
  const started = Date.now(), deadline = started + options.seconds * 1000;
  const baseline = app ? await app.sample() : null;
  const sampleOffset = app?.samples.length ?? 0;
  const latencies = [], statuses = {};
  let inFlight = 0, peakInFlight = 0, nextSlot = started, failures = 0, stopped = false;
  async function virtualUser(index) {
    await sleep(Math.floor((index % 100) / 100 * Math.min(options.thinkMs || 100, 1000)));
    let turn = index;
    while (Date.now() < deadline && !stopped) {
      if (inFlight >= options.inflight) { await sleep(5); continue; }
      const now = Date.now();
      if (now < nextSlot) { await sleep(Math.min(25, nextSlot - now)); continue; }
      nextSlot = now + 1000 / options.rps;
      const route = turn++ % 4 === 0 ? '/api/master-data/structures' : '/api/auth/profile';
      inFlight++; peakInFlight = Math.max(peakInFlight, inFlight);
      const requestStart = performance.now();
      try {
        const response = await fetch(origin + route, {
          headers: { Authorization: 'Bearer ' + tokens[index % tokens.length] }, redirect: 'error', signal: AbortSignal.timeout(10000),
        });
        await response.arrayBuffer();
        statuses[response.status] = (statuses[response.status] || 0) + 1;
        if (!response.ok) { failures++; if (response.status === 429) stopped = true; }
      } catch {
        statuses.network = (statuses.network || 0) + 1; failures++;
      } finally {
        latencies.push(performance.now() - requestStart); inFlight--;
      }
      if (latencies.length >= 10 && failures / latencies.length > 0.05) stopped = true;
      if (options.thinkMs) await sleep(options.thinkMs);
    }
  }
  await Promise.all(Array.from({ length: users }, (_, index) => virtualUser(index)));
  const end = app ? await app.sample() : null;
  const samples = app ? [baseline, ...app.samples.slice(sampleOffset), end].filter(Boolean) : [];
  const elapsed = (Date.now() - started) / 1000;
  const max = key => samples.length ? Math.max(...samples.map(sample => sample[key])) : null;
  return {
    users, requests: latencies.length, failures, statuses, stoppedEarly: stopped, elapsedSeconds: +elapsed.toFixed(2),
    requestsPerSecond: +(latencies.length / elapsed).toFixed(2), peakInFlight,
    latencyMs: Object.fromEntries([['p50', .5], ['p95', .95], ['p99', .99]].map(([key, q]) =>
      [key, latencies.length ? +percentile(latencies, q).toFixed(1) : null])),
    serverMemoryMiB: baseline ? {
      baselineRss: +(baseline.rss / 1048576).toFixed(1), peakRss: +(max('rss') / 1048576).toFixed(1),
      baselineHeap: +(baseline.heapUsed / 1048576).toFixed(1), peakHeap: +(max('heapUsed') / 1048576).toFixed(1),
      peakExternal: +(max('external') / 1048576).toFixed(1),
      cpuPercent: +((end.cpuMicros - baseline.cpuMicros) / (elapsed * 10000)).toFixed(1),
      eventLoopP99MsSinceStart: +max('eventLoopP99Ms').toFixed(1),
    } : null,
  };
}

async function main() {
  const options = parseLoadOptions(process.argv.slice(2));
  let backend, app;
  try {
    if (options.target === 'mock') backend = await startMock(options);
    else backend = await createVqeFixture(options.identities);
    let origin;
    if (options.target === 'vqe-hosted') {
      const { computeSourceFingerprint } = await import('./build-source-fingerprint.mjs');
      const { verifyDeployment } = await import('./verify-deployment-target.mjs');
      await verifyDeployment({ baseUrl: hostedOrigin, expectedSupabaseUrl: backend.url,
        expectedSourceSha256: computeSourceFingerprint(root) });
      origin = hostedOrigin;
    } else {
      app = await startApp(backend); origin = app.origin;
    }
    const tokens = backend.tokens ?? [backend.token];
    for (const route of ['/api/auth/profile', '/api/master-data/structures']) {
      const response = await fetch(origin + route, { headers: { Authorization: 'Bearer ' + tokens[0] },
        redirect: 'error', signal: AbortSignal.timeout(10000) });
      await response.body?.cancel();
      if (response.status !== 200) throw new Error('Pemeriksaan awal ' + route + ' menghasilkan HTTP ' + response.status + '.');
    }
    const results = [];
    for (const users of options.users) {
      const result = await runLevel(options, users, origin, tokens, app);
      results.push(result);
      if (result.stoppedEarly || result.failures) break;
    }
    console.log(JSON.stringify({ target: options.target, limits: {
      identities: options.identities, rps: options.rps, maxInflight: options.inflight, secondsPerLevel: options.seconds,
      thinkMs: options.thinkMs, mockRecords: options.target === 'mock' ? options.records : null,
      mockBackendDelayMs: options.target === 'mock' ? options.backendDelayMs : null,
    }, workload: '75% profile, 25% master-data structures; synthetic identities shared across virtual users', results }, null, 2));
    if (results.some(result => result.stoppedEarly || result.failures)) process.exitCode = 1;
  } finally {
    await stopApp(app?.child);
    await close(backend?.server);
    if (backend?.cleanup) {
      const isolated = await backend.cleanup();
      console.error('Fixture VQE diisolasi: ' + JSON.stringify(isolated));
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error('Uji beban gagal: ' + String(error.message).slice(0, 200)); process.exitCode = 1; });
}
