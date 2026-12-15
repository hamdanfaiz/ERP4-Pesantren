import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'erp4-archive-test-'));
const key = path.join(dir, 'key'), wrong = path.join(dir, 'wrong'), archive = path.join(dir, 'archive.enc');
const payload = randomBytes(128 * 1024);
function run(mode, file, keyFile = key, input) {
  return spawnSync(process.execPath, ['scripts/encrypted-archive.mjs', mode, file], {
    input, env: { ...process.env, ERP4_ARCHIVE_KEY_FILE: keyFile }, maxBuffer: 1024 * 1024,
  });
}
try {
  writeFileSync(key, randomBytes(32), { mode: 0o600, flag: 'wx' });
  writeFileSync(wrong, randomBytes(32), { mode: 0o600, flag: 'wx' });
  assert.equal(run('encrypt', archive, key, payload).status, 0);
  assert.notEqual(run('encrypt', archive, key, payload).status, 0);
  assert.equal(run('verify', archive).status, 0);
  const original = readFileSync(archive);
  assert.equal(run('encrypt', archive, key, payload).status === 0, false);
  assert.deepEqual(readFileSync(archive), original);
  assert.deepEqual(run('decrypt', archive).stdout, payload);
  assert.notEqual(run('verify', archive, wrong).status, 0);
  const wrongKey = run('decrypt', archive, wrong);
  assert.notEqual(wrongKey.status, 0);
  assert.equal(wrongKey.stdout.length, 0);
  const corrupted = readFileSync(archive); corrupted[corrupted.length - 1] ^= 1; writeFileSync(archive, corrupted);
  const result = run('decrypt', archive);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout.length, 0);
  writeFileSync(archive, Buffer.from('truncated'));
  assert.notEqual(run('verify', archive).status, 0);
} finally {
  for (const file of [key, wrong, archive]) if (existsSync(file)) unlinkSync(file);
  rmdirSync(dir);
}
console.log('Arsip sintetis terenkripsi, pemulihan, dan penolakan arsip rusak lulus.');
