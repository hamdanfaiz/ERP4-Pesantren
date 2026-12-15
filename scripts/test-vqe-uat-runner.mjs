import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { runSuite, selectSuite, vqeSuite } from './run-vqe-uat.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
assert.equal(new Set(vqeSuite.map(test => test.name)).size, vqeSuite.length);
assert.equal(new Set(vqeSuite.map(test => test.file)).size, vqeSuite.length);
for (const test of vqeSuite) assert.ok(existsSync(path.join(root, 'scripts', test.file)), test.file);
assert.throws(() => selectSuite(['../../production']), /tidak dikenal/);
assert.deepEqual(selectSuite(['tahfidz', 'tahfidz']).map(test => test.name), ['tahfidz']);
const seen = [];
const results = await runSuite([{ name: 'a' }, { name: 'b' }, { name: 'c' }], async test => {
  seen.push(test.name);
  return test.name === 'b' ? 1 : 0;
});
assert.deepEqual(seen, ['a', 'b']);
assert.deepEqual(results.map(result => result.passed), [true, false]);
const runner = path.join(root, 'scripts', 'run-vqe-uat.mjs');
const listed = spawnSync(process.execPath, [runner, '--list'], { encoding: 'utf8' });
assert.equal(listed.status, 0);
assert.equal(listed.stdout.trim().split(/\r?\n/).length, vqeSuite.length);
const rejected = spawnSync(process.execPath, [runner], {
  encoding: 'utf8', env: { ...process.env, ERP4_SUPABASE_TEST_TARGET: 'production' },
});
assert.equal(rejected.status, 1);
assert.match(rejected.stderr, /memerlukan ERP4_SUPABASE_TEST_TARGET=staging/);
console.log(`Runner VQE terverifikasi tanpa koneksi eksternal untuk ${vqeSuite.length} uji.`);
