import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildPtsasReviewBundle, writePtsasReviewBundle, verifyPtsasReviewBundle } from './lib/ptsas-review-bundle.mjs';

const bundle = buildPtsasReviewBundle();
assert.equal(bundle.manifest.steps.length, bundle.manifest.pending_count + bundle.manifest.bridge_count);
assert.deepEqual(bundle.manifest.steps.filter((step) => step.kind === 'bridge').map((step) => step.bridge),
  ['ga', 'marketplace', 'remaining']);
assert.equal(bundle.manifest.steps.filter((step) => step.ledger).length, bundle.manifest.pending_count);
const base = mkdtempSync(path.join(tmpdir(), 'erp4-ptsas-review-test-'));
const target = path.join(base, 'bundle');
try {
  assert.equal(writePtsasReviewBundle(target).verified, true);
  assert.equal(verifyPtsasReviewBundle(target).steps, bundle.manifest.steps.length);
  assert.throws(() => writePtsasReviewBundle(target));
  const first = bundle.manifest.steps[0].file;
  const firstPath = path.join(target, first);
  const original = readFileSync(firstPath, 'utf8');
  writeFileSync(firstPath, original + '\n-- changed\n');
  assert.throws(() => verifyPtsasReviewBundle(target), /SQL differs/);
  writeFileSync(firstPath, original);
  const manifestPath = path.join(target, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.steps.reverse();
  writeFileSync(manifestPath, JSON.stringify(manifest));
  assert.throws(() => verifyPtsasReviewBundle(target), /manifest differs/);
  writeFileSync(manifestPath, JSON.stringify(bundle.manifest));
  writeFileSync(path.join(target, 'unexpected.sql'), '-- unexpected');
  assert.throws(() => verifyPtsasReviewBundle(target), /file list differs/);
  assert.ok(readdirSync(target).length > bundle.files.size);
} finally {
  // Only remove the directory created by mkdtemp directly beneath the OS temp directory.
  if (path.dirname(base) !== path.resolve(tmpdir()) || !path.basename(base).startsWith('erp4-ptsas-review-test-')) {
    throw new Error('Unexpected temporary directory.');
  }
  rmSync(base, { recursive: true, force: true });
}
console.log('PTSAS review bundle integrity and tamper tests passed.');
