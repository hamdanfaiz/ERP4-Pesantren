import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeSourceFingerprint } from './build-source-fingerprint.mjs';
import { verifyDeployment } from './verify-deployment-target.mjs';
import { createVqeFixture } from './load-test-erp4.mjs';
import { assertWriteLoadTarget } from './load-test-vqe-writes.mjs';

export const hostedVqeOrigin = 'https://lightgreen-jay-425688.hostingersite.com';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function runHostedWriteSmoke(origin, tokens, fetchRequest = fetch, pause = sleep) {
  if (origin !== hostedVqeOrigin || tokens.length !== 2) throw new Error('Target smoke harus preview VQE dan dua akun uji.');
  const saved = new Map(), run = randomUUID().slice(0, 8);
  let nextStart = 0;
  async function request(route, token, record) {
    const now = Date.now(), delay = Math.max(0, nextStart - now);
    nextStart = Math.max(now, nextStart) + 550;
    if (delay) await pause(delay);
    const response = await fetchRequest(origin + route, {
      method: record ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(record ? { body: JSON.stringify({ record }) } : {}),
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    return { status: response.status, data: await response.json() };
  }
  for (let wave = 0; wave < 2; wave++) {
    const attempts = await Promise.allSettled(tokens.map(async (token, index) => {
      const name = 'Uji Hosting ' + run + ' ' + wave + '-' + index;
      const response = await request('/api/master-data/structures/Gedung', token, { name, status: 'Active' });
      if (response.status !== 201 || !response.data?.record?.id) throw new Error('Simpan staging gagal.');
      return { id: String(response.data.record.id), name };
    }));
    if (attempts.some(a => a.status !== 'fulfilled')) throw new Error('Simpan staging gagal.');
    for (const attempt of attempts) {
      const { id, name } = attempt.value;
      if (saved.has(id)) throw new Error('ID hasil simpan staging duplikat.');
      saved.set(id, name);
    }
    const read = await request('/api/master-data/structures', tokens[0]);
    if (read.status !== 200 || !Array.isArray(read.data?.records)) throw new Error('Baca staging gagal.');
    const found = new Map(read.data.records.map(r => [String(r.id), r.name]));
    for (const [id, name] of saved) if (found.get(id) !== name) throw new Error('Baca ulang staging tidak cocok.');
  }
  return { writesVerified: saved.size, readbacks: 2, maxConcurrentRequests: 2, minStartIntervalMs: 550 };
}

async function main() {
  assertWriteLoadTarget(process.env, process.argv.slice(2));
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  await verifyDeployment({ baseUrl: hostedVqeOrigin, expectedSupabaseUrl: process.env.SUPABASE_URL,
    expectedSourceSha256: computeSourceFingerprint(root) });
  let fixture, report, isolation;
  try {
    fixture = await createVqeFixture(2);
    report = await runHostedWriteSmoke(hostedVqeOrigin, fixture.tokens);
  } finally {
    if (fixture?.cleanup) isolation = await fixture.cleanup();
  }
  console.log(JSON.stringify({ target: 'vqe-hosted', ...report, isolation }));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(() => { console.error('Uji simpan hosting VQE gagal. Periksa target, build dan isolasi fixture.'); process.exitCode = 1; });
}
