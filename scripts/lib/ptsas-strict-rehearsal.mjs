import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRehearsalManifest, assertManifestMatches } from '../plan-ptsas-cutover-rehearsal.mjs';
import { buildPtsasBridge } from './ptsas-bridge-candidates.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pinnedPlan = 'scripts/fixtures/ptsas-cutover-rehearsal-2026-12-31-r130.json';
const pinnedSequence = 'scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-31-r130.json';
const readJson = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const digest = (value) => createHash('sha256').update(value.replace(/\r\n/g, '\n')).digest('hex');
const insertionVersion = '20270412000000';

// This sequence is an isolated replay experiment. It cannot connect to a database.
export function buildStrictSequence(manifest) {
  const pending = manifest.pending_in_source_order;
  const versions = pending.map((entry) => entry.version);
  if (manifest.project_ref !== 'ptsasgdvgrbdtgyqieie' || !versions.includes(insertionVersion)
    || new Set(versions).size !== versions.length
    || versions.some((version, i) => !/^\d{14}$/.test(version) || (i > 0 && version <= versions[i - 1]))
    || pending.some((entry) => !/^[a-f0-9]{64}$/.test(entry.sha256))) {
    throw new Error('Invalid PTSAS rehearsal source order.');
  }
  const bridge = (name) => ({ kind: 'bridge', bridge: name, sha256: digest(buildPtsasBridge(name)) });
  const steps = [];
  for (const entry of pending) {
    if (entry.version === insertionVersion) steps.push(bridge('ga'), bridge('marketplace'));
    steps.push({ kind: 'migration', version: entry.version, sha256: entry.sha256 });
  }
  steps.push(bridge('remaining'));
  return { format: 1, scope: 'isolated synthetic replay only', project_ref: manifest.project_ref,
    source_inventory_sha256: manifest.source_inventory_sha256,
    baseline_versions_sha256: manifest.baseline_versions_sha256, steps };
}

export function assertStrictSequence(actual, pinned) {
  if (JSON.stringify(actual) !== JSON.stringify(pinned)) {
    throw new Error('PTSAS strict rehearsal sequence differs. Review source and bridge SQL before regeneration.');
  }
}

export function verifyStrictSequence() {
  const manifest = buildRehearsalManifest();
  assertManifestMatches(manifest, readJson(pinnedPlan));
  const sequence = buildStrictSequence(manifest);
  assertStrictSequence(sequence, readJson(pinnedSequence));
  return sequence;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--emit') {
    process.stdout.write(JSON.stringify(buildStrictSequence(buildRehearsalManifest()), null, 2) + '\n');
  } else if (process.argv[2] === '--check') {
    console.log(JSON.stringify({ steps: verifyStrictSequence().steps.length, productionAuthorized: false }));
  } else {
    throw new Error('Use --check or --emit. This tool never executes SQL.');
  }
}

