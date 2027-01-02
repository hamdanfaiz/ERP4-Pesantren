import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRehearsalManifest } from './plan-ptsas-cutover-rehearsal.mjs';
import { buildStrictSequence, assertStrictSequence, verifyStrictSequence } from './lib/ptsas-strict-rehearsal.mjs';

const manifest = buildRehearsalManifest();
const sequence = verifyStrictSequence();
function assertReviewedSequenceRevision(actual, expected, reviewedVersions) {
  assert.equal(actual.length, expected.length);
  const observed = new Set();
  for (let index = 0; index < actual.length; index += 1) {
    const now = actual[index];
    const then = expected[index];
    if (now.kind === 'migration' && reviewedVersions.has(now.version)) {
      assert.equal(now.version, then.version);
      assert.notEqual(now.sha256, then.sha256, `reviewed migration revision ${now.version} must remain visible`);
      observed.add(now.version);
    } else {
      assert.deepEqual(now, then);
    }
  }
  assert.deepEqual([...observed].sort(), [...reviewedVersions].sort());
}
const previousCurrent = JSON.parse(readFileSync('scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-29-r128.json', 'utf8'));
assert.equal(sequence.steps.length, previousCurrent.steps.length + 18);
assertReviewedSequenceRevision(
  sequence.steps.slice(0, previousCurrent.steps.length - 1), previousCurrent.steps.slice(0, -1),
  new Set([]),
);
assert.deepEqual(sequence.steps.slice(previousCurrent.steps.length - 1, -1).map((step) => step.version), [
  '20270923000000', '20270924000000', '20270925000000', '20270926000000',
  '20270927000000', '20270928000000', '20270929000000', '20270930000000',
  '20271001000000', '20271002000000', '20271003000000', '20271004000000',
  '20271005000000', '20271006000000', '20271007000000', '20271008000000', '20271009000000', '20271010000000',
]);
assert.deepEqual(sequence.steps.at(-1), previousCurrent.steps.at(-1));
const previous = JSON.parse(readFileSync('scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-16.json', 'utf8'));
const oldVersions = new Set(previous.steps.filter((step) => step.kind === 'migration').map((step) => step.version));
assertReviewedSequenceRevision(
  sequence.steps.filter((step) => step.kind === 'bridge' || oldVersions.has(step.version)),
  previous.steps,
  new Set([]),
);
const previousRelease = JSON.parse(readFileSync('scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-25-r120.json', 'utf8'));
const approvedRevisions = new Set([
  '20270815000000', '20270817000000', '20270908000000',
]);
const observedRevisions = new Set();
const strictPrefix = sequence.steps.slice(0, previousRelease.steps.length - 1);
assert.equal(strictPrefix.length, previousRelease.steps.length - 1);
for (let index = 0; index < strictPrefix.length; index += 1) {
  const now = strictPrefix[index];
  const then = previousRelease.steps[index];
  if (now.kind === 'migration' && approvedRevisions.has(now.version)) {
    assert.equal(now.version, then.version);
    assert.notEqual(now.sha256, then.sha256, `approved migration revision ${now.version} must remain visible`);
    observedRevisions.add(now.version);
  } else {
    assert.deepEqual(now, then);
  }
}
assert.deepEqual([...observedRevisions].sort(), [...approvedRevisions].sort());
const priorRehearsal = JSON.parse(readFileSync('scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-26-r121.json', 'utf8'));
const changedCurrentRevisions = new Set(['20270908000000', '20270914000000']);
const observedCurrentRevisions = new Set();
assert.equal(sequence.steps.length, priorRehearsal.steps.length + 24);
for (let index = 0; index < priorRehearsal.steps.length - 1; index += 1) {
  const now = sequence.steps[index];
  const then = priorRehearsal.steps[index];
  if (now.kind === 'migration' && changedCurrentRevisions.has(now.version)) {
    assert.equal(now.version, then.version);
    assert.notEqual(now.sha256, then.sha256, `approved migration revision ${now.version} must remain visible`);
    observedCurrentRevisions.add(now.version);
  } else {
    assert.deepEqual(now, then);
  }
}
assert.deepEqual([...observedCurrentRevisions].sort(), [...changedCurrentRevisions].sort());
assert.deepEqual(sequence.steps.slice(previousRelease.steps.length - 1, -1).map((step) => step.version), [
  '20270913000000', '20270914000000', '20270915000000', '20270916000000', '20270917000000', '20270918000000', '20270919000000', '20270920000000', '20270921000000', '20270922000000', '20270923000000', '20270924000000', '20270925000000',
  '20270926000000', '20270927000000', '20270928000000', '20270929000000', '20270930000000', '20271001000000', '20271002000000', '20271003000000', '20271004000000', '20271005000000', '20271006000000', '20271007000000', '20271008000000', '20271009000000', '20271010000000',
]);
assert.deepEqual(sequence.steps.slice(-13, -1).map((step) => step.version), [
  '20270929000000', '20270930000000', '20271001000000', '20271002000000',
  '20271003000000', '20271004000000', '20271005000000', '20271006000000', '20271007000000',
  '20271008000000', '20271009000000', '20271010000000',
]);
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
