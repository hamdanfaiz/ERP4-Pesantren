import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRehearsalManifest } from './plan-ptsas-cutover-rehearsal.mjs';
import { buildStrictSequence, assertStrictSequence, verifyStrictSequence } from './lib/ptsas-strict-rehearsal.mjs';

const manifest = buildRehearsalManifest();
const sequence = verifyStrictSequence();
const previous = JSON.parse(readFileSync('scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-16.json', 'utf8'));
const oldVersions = new Set(previous.steps.filter((step) => step.kind === 'migration').map((step) => step.version));
assert.deepEqual(sequence.steps.filter((step) => step.kind === 'bridge' || oldVersions.has(step.version)), previous.steps);
const previousRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-25-r118.json', 'utf8'));
assert.deepEqual(sequence.steps.slice(0, previousRelease.steps.length - 1), previousRelease.steps.slice(0, -1));
assert.equal(sequence.steps.at(-2).version, '20270911000000');
assert.equal(sequence.steps.at(-1).bridge, 'remaining');
assert.equal(sequence.steps.filter((step) => step.kind === 'migration').length, manifest.pending_count);
assert.deepEqual(sequence.steps.filter((step) => step.kind === 'bridge').map((step) => step.bridge),
  ['ga', 'marketplace', 'remaining']);
const position = sequence.steps.findIndex((step) => step.version === '20270412000000');
assert.equal(sequence.steps[position - 2].bridge, 'ga');
assert.equal(sequence.steps[position - 1].bridge, 'marketplace');
assert.equal(sequence.steps.at(-1).bridge, 'remaining');
for (const mutate of [
  (s) => s.steps.reverse(), (s) => s.steps.splice(1, 1),
  (s) => { s.steps[position - 1].sha256 = '0'.repeat(64); },
  (s) => { s.project_ref = 'vqemuyzveuirlkvdggjd'; },
]) {
  const changed = structuredClone(sequence);
  mutate(changed);
  assert.throws(() => assertStrictSequence(sequence, changed), /sequence differs/);
}
const invalid = structuredClone(manifest);
invalid.pending_in_source_order.reverse();
assert.throws(() => buildStrictSequence(invalid), /source order/);
console.log('Pinned PTSAS strict rehearsal sequence and tamper checks passed.');
