import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { decryptArchive, encryptArchive, verifyArchive } from './encrypted-archive.mjs';
import { tsImport } from 'tsx/esm/api';

const directory = mkdtempSync(path.join(tmpdir(), 'erp4-counseling-key-recovery-'));
const archivePath = path.join(directory, 'synthetic-counseling-keys.enc');
const archiveKey = randomBytes(32);
const encryptionKey = randomBytes(32).toString('hex');
const fingerprintKey = randomBytes(32).toString('hex');
const syntheticNote = 'Catatan pemulihan sintetis; bukan data santri nyata.';
const syntheticAttachment = Buffer.from('%PDF-1.7\nsynthetic key recovery\n%%EOF\n', 'utf8');
const priorEnvironment = {
  encryption: process.env.COUNSELING_ENCRYPTION_KEY,
  fingerprint: process.env.COUNSELING_FINGERPRINT_KEY,
};

function outputCollector(chunks) {
  return new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
}

function restoreEnvironment(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

let backupPayload;
let restoredPayload;
let archiveBytes;
try {
  process.env.COUNSELING_ENCRYPTION_KEY = encryptionKey;
  process.env.COUNSELING_FINGERPRINT_KEY = fingerprintKey;
  const counseling = await tsImport('../src/server/supabaseBoardingCounseling.ts', import.meta.url);
  const ciphertext = counseling.encryptBoardingCounselingNote(syntheticNote);
  const fingerprint = counseling.counselingAttachmentFingerprint(syntheticAttachment);

  backupPayload = Buffer.from(JSON.stringify({
    version: 1,
    encryptionKey,
    fingerprintKey,
  }), 'utf8');
  await encryptArchive(Readable.from([backupPayload]), archivePath, archiveKey);
  backupPayload.fill(0);
  backupPayload = undefined;

  await verifyArchive(archivePath, archiveKey);
  archiveBytes = readFileSync(archivePath);
  assert.equal(archiveBytes.includes(Buffer.from(encryptionKey, 'utf8')), false,
    'the persisted recovery archive must not contain the encryption key in plaintext');
  assert.equal(archiveBytes.includes(Buffer.from(fingerprintKey, 'utf8')), false,
    'the persisted recovery archive must not contain the fingerprint key in plaintext');
  archiveBytes.fill(0);
  archiveBytes = undefined;

  const unrelatedArchiveKey = randomBytes(32);
  const rejectedOutput = [];
  await assert.rejects(
    () => decryptArchive(archivePath, unrelatedArchiveKey, outputCollector(rejectedOutput)),
    'an archive encrypted under another key must not restore',
  );
  assert.equal(rejectedOutput.length, 0, 'failed restore must not emit partial plaintext');
  unrelatedArchiveKey.fill(0);

  process.env.COUNSELING_ENCRYPTION_KEY = randomBytes(32).toString('hex');
  assert.throws(() => counseling.decryptBoardingCounselingNote(ciphertext),
    'old ciphertext must fail closed under an unrelated encryption key');

  const chunks = [];
  await decryptArchive(archivePath, archiveKey, outputCollector(chunks));
  restoredPayload = Buffer.concat(chunks);
  const restored = JSON.parse(restoredPayload.toString('utf8'));
  assert.equal(restored.version, 1);
  assert.match(restored.encryptionKey, /^[0-9a-f]{64}$/);
  assert.match(restored.fingerprintKey, /^[0-9a-f]{64}$/);
  assert.notEqual(restored.encryptionKey, restored.fingerprintKey);

  process.env.COUNSELING_ENCRYPTION_KEY = restored.encryptionKey;
  process.env.COUNSELING_FINGERPRINT_KEY = restored.fingerprintKey;
  assert.equal(counseling.decryptBoardingCounselingNote(ciphertext), syntheticNote,
    'restored key must decrypt ciphertext created before the archive/restore cycle');
  assert.equal(counseling.counselingAttachmentFingerprint(syntheticAttachment), fingerprint,
    'restored fingerprint key must preserve the original attachment fingerprint');

  console.log('Synthetic counseling key recovery passed: encrypted archive persisted, wrong-key restore rejected without plaintext output, and restored keys recovered prior note/fingerprint fixtures.');
} finally {
  backupPayload?.fill(0);
  restoredPayload?.fill(0);
  archiveBytes?.fill(0);
  archiveKey.fill(0);
  restoreEnvironment('COUNSELING_ENCRYPTION_KEY', priorEnvironment.encryption);
  restoreEnvironment('COUNSELING_FINGERPRINT_KEY', priorEnvironment.fingerprint);
  try { unlinkSync(archivePath); } catch {}
  try { rmdirSync(directory); } catch {}
}
