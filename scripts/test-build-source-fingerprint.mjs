import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { computeSourceFingerprint, computeSourceParts } from './build-source-fingerprint.mjs';

const root = mkdtempSync(path.join(tmpdir(), 'erp4-fingerprint-test-'));
try {
  function write(name, text) {
    const destination = path.join(root, name);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, text);
  }
  for (const name of ['server.ts', 'vite.config.ts', 'tsconfig.json', 'index.html', 'package.json',
    'scripts/build-source-fingerprint.mjs', 'scripts/start-production.mjs', 'src/main.tsx', 'supabase/migrations/001.sql']) write(name, 'a\nb\n');
  const baseline = computeSourceFingerprint(root);
  const initialParts = computeSourceParts(root);
  write('package-lock.json', '{"version":1}');
  assert.equal(computeSourceFingerprint(root), baseline, 'Host package-lock rewrites do not change source identity.');
  assert.notEqual(computeSourceParts(root).locks, initialParts.locks, 'Lockfile changes remain visible separately.');
  assert.match(baseline, /^[a-f0-9]{64}$/);
  write('src/main.tsx', 'a\r\nb\r\n');
  write('.env', 'secret');
  write('src/.env', 'secret');
  assert.equal(computeSourceFingerprint(root), baseline, 'Line endings and environment files do not affect the fingerprint.');
  write('src/main.tsx', 'changed');
  assert.notEqual(computeSourceFingerprint(root), baseline, 'Runtime source changes affect the fingerprint.');
  write('src/main.tsx', 'a\nb\n');
  write('supabase/migrations/001.sql', 'changed');
  assert.notEqual(computeSourceFingerprint(root), baseline, 'Migration changes affect the fingerprint.');
  console.log('Sidik sumber build terverifikasi tanpa koneksi eksternal.');
} finally {
  const resolved = path.resolve(root);
  assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
  assert.ok(path.basename(resolved).startsWith('erp4-fingerprint-test-'));
  rmSync(resolved, { recursive: true, force: true });
}
