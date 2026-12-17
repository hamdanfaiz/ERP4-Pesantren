import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRehearsalManifest } from '../plan-ptsas-cutover-rehearsal.mjs';
import { verifyStrictSequence } from './ptsas-strict-rehearsal.mjs';
import { buildPtsasBridge } from './ptsas-bridge-candidates.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const normalize = (text) => text.replace(/\r\n/g, '\n');
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// The diagnostic sequence is a review candidate. This module has no database
// connection or execution path and never updates a migration ledger.
export function buildPtsasReviewBundle() {
  if (realpathSync(process.cwd()) !== realpathSync(root)) throw new Error('Run from the repository root.');
  const sequence = verifyStrictSequence();
  const plan = buildRehearsalManifest();
  const migrations = new Map(plan.pending_in_source_order.map((entry) => [entry.version, entry]));
  const files = new Map();
  const steps = sequence.steps.map((step, index) => {
    const ordinal = String(index + 1).padStart(3, '0');
    const migration = step.kind === 'migration' ? migrations.get(step.version) : null;
    if (step.kind === 'migration' && !migration) throw new Error('Missing migration in manifest.');
    const sql = normalize(step.kind === 'migration'
      ? readFileSync(path.join(root, 'supabase/migrations', migration.file), 'utf8')
      : buildPtsasBridge(step.bridge));
    if (sha256(sql) !== step.sha256) throw new Error('SQL fingerprint differs from the pinned rehearsal.');
    const file = ordinal + '_' + (migration ? migration.file : 'bridge_' + step.bridge + '.sql');
    if (files.has(file)) throw new Error('Duplicate bundle file.');
    files.set(file, sql);
    return {
      order: index + 1, kind: step.kind, file, sha256: step.sha256,
      ledger: migration ? { version: migration.version, name: migration.file.slice(15, -4) } : null,
      bridge: step.kind === 'bridge' ? step.bridge : null
    };
  });
  const manifest = {
    format: 1, scope: 'review candidate only; no SQL execution or Production authorization',
    project_ref: sequence.project_ref,
    source_inventory_sha256: sequence.source_inventory_sha256,
    baseline_versions_sha256: sequence.baseline_versions_sha256,
    baseline_count: plan.baseline_count,
    pending_count: plan.pending_count,
    bridge_count: steps.filter((step) => step.kind === 'bridge').length,
    steps
  };
  return { manifest, files };
}

export function writePtsasReviewBundle(destination) {
  const bundle = buildPtsasReviewBundle();
  const target = path.resolve(destination);
  // Exclusive creation protects an existing directory and its contents.
  mkdirSync(target);
  writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(bundle.manifest, null, 2) + '\n', { flag: 'wx' });
  for (const [name, sql] of bundle.files) writeFileSync(path.join(target, name), sql, { flag: 'wx' });
  return verifyPtsasReviewBundle(target);
}

export function verifyPtsasReviewBundle(destination) {
  const bundle = buildPtsasReviewBundle();
  const target = path.resolve(destination);
  if (!lstatSync(target).isDirectory() || lstatSync(target).isSymbolicLink()) throw new Error('Expected a real bundle directory.');
  const expected = new Set(['manifest.json', ...bundle.files.keys()]);
  const actual = readdirSync(target);
  if (actual.length !== expected.size || actual.some((name) => !expected.has(name))) throw new Error('Bundle file list differs.');
  for (const name of actual) {
    const stat = lstatSync(path.join(target, name));
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Bundle entries must be regular files.');
  }
  const manifest = JSON.parse(readFileSync(path.join(target, 'manifest.json'), 'utf8'));
  if (JSON.stringify(manifest) !== JSON.stringify(bundle.manifest)) throw new Error('Bundle manifest differs from pinned source.');
  for (const [name, sql] of bundle.files) {
    if (readFileSync(path.join(target, name), 'utf8') !== sql) throw new Error('Bundle SQL differs: ' + name);
  }
  return { project_ref: manifest.project_ref, steps: manifest.steps.length,
    migrations: manifest.pending_count, bridges: manifest.bridge_count, verified: true };
}
