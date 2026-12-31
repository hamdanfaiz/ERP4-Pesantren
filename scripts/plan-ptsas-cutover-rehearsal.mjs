import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = 'scripts/fixtures/ptsas-cutover-rehearsal-2026-12-31-r130.json';
const ledgerPath = 'scripts/fixtures/ptsas-ledger-versions-2026-12-15.json';
const reviewPath = 'scripts/fixtures/ptsas-ledger-statement-review-2026-12-15.json';
const inputs = [
  'scripts/plan-ptsas-cutover-rehearsal.mjs',
  'scripts/diagnose-ptsas-migration-replay.mjs',
  'scripts/lib/ptsas-bridge-candidates.mjs',
  'scripts/lib/ptsas-strict-rehearsal.mjs',
  'scripts/test-ptsas-strict-rehearsal-sequence.mjs',
  'scripts/preflight-supabase-migrations.mjs',
  'scripts/test-ptsas-ledger-review.mjs',
  'scripts/compare-replay-catalog.mjs',
  'scripts/compare-schema-rehearsal-catalog.mjs',
  'scripts/lib/compare-catalog-summary.mjs',
  'scripts/lib/compare-catalog-fingerprints.mjs',
  'scripts/fixtures/ptsas-ledger-versions-2026-12-15.json',
  'scripts/fixtures/ptsas-ledger-statement-review-2026-12-15.json',
  'scripts/fixtures/ptsas-catalog-summary-2026-12-15.json',
  'scripts/fixtures/ptsas-catalog-details-2026-12-15.json',
  'scripts/fixtures/catalog-detail-select.sql',
  'scripts/fixtures/public-catalog-fingerprint.sql',
  'scripts/fixtures/operational-function-chain-fingerprints.sql',
  'docs/active/06_DATABASE/SCHEMA_REHEARSAL_CATALOG_READ_ONLY.sql',
  'docs/active/06_DATABASE/PTSAS_EDUCATION_SEED_RESTORE_READ_ONLY.sql',
  'docs/active/06_DATABASE/RESTORED_PTSAS_BACKFILL_PREFLIGHT_READ_ONLY.sql',
  'scripts/encrypted-archive.mjs',
  'scripts/test-encrypted-archive.mjs',
  'scripts/test-synthetic-backup-restore.sh',
];
const digest = (value) => createHash('sha256').update(value).digest('hex');
const read = (base, file) => readFileSync(path.join(base, file), 'utf8').replace(/\r\n/g, '\n');
const json = (base, file) => JSON.parse(read(base, file));

export function classifyVersions(files, ledger, review) {
  if (ledger.project_ref !== 'ptsasgdvgrbdtgyqieie' || review.project_ref !== ledger.project_ref) {
    throw new Error('Unexpected Production project reference.');
  }
  const source = new Map();
  for (const file of files) {
    const match = /^(\d{14})_([a-z0-9_]+)\.sql$/.exec(file);
    if (!match || source.has(match[1])) throw new Error('Invalid or duplicate migration: ' + file);
    source.set(match[1], { version: match[1], name: match[2], file });
  }
  const applied = [...ledger.versions].sort();
  const rows = new Map(review.rows.map((row) => [row.version, row]));
  if (!applied.length || new Set(applied).size !== applied.length || rows.size !== review.rows.length
      || rows.size !== applied.length) throw new Error('Invalid ledger review coverage.');
  for (const version of applied) {
    const migration = source.get(version);
    const row = rows.get(version);
    if (!migration || !row || row.source_name !== migration.name
        || !['match', 'missing_metadata', 'different'].includes(row.status)) {
      throw new Error('Unreconciled ledger version: ' + version);
    }
  }
  const highWater = applied.at(-1);
  const pending = [...source.values()].filter((m) => !rows.has(m.version))
    .sort((a, b) => a.version.localeCompare(b.version));
  return { source, applied, rows, highWater, pending };
}

export function buildRehearsalManifest(base = root) {
  const ledger = json(base, ledgerPath);
  const review = json(base, reviewPath);
  const files = readdirSync(path.join(base, 'supabase/migrations'))
    .filter((file) => file.toLowerCase().endsWith('.sql')).sort();
  const plan = classifyVersions(files, ledger, review);
  const sourceRecords = [...plan.source.values()].map((m) => ({
    version: m.version, file: m.file, sha256: digest(read(base, 'supabase/migrations/' + m.file)),
  }));
  const byVersion = new Map(sourceRecords.map((record) => [record.version, record]));
  const exceptions = plan.applied.filter((v) => plan.rows.get(v).status !== 'match').map((version) => ({
    version, status: plan.rows.get(version).status,
  }));
  return {
    format: 1,
    project_ref: ledger.project_ref,
    evidence: '2026-12-15 metadata snapshot; refresh before any promotion',
    execution: 'none; review and isolated rehearsal only',
    source_count: sourceRecords.length,
    source_inventory_sha256: digest(JSON.stringify(sourceRecords)),
    baseline_count: plan.applied.length,
    baseline_versions_sha256: digest(JSON.stringify(plan.applied)),
    high_water: plan.highWater,
    pending_count: plan.pending.length,
    pending_at_or_before_high_water: plan.pending.filter((m) => m.version <= plan.highWater).length,
    historical_statement_exceptions: exceptions,
    pending_in_source_order: plan.pending.map((m) => ({
      ...byVersion.get(m.version), at_or_before_high_water: m.version <= plan.highWater,
    })),
    rehearsal_inputs: inputs.map((file) => ({ file, sha256: digest(read(base, file)) })),
    production_gates: [
      'Refresh live ledger and catalog fingerprints and reconcile every difference.',
      'Prove an authorized recoverable backup and isolated restore including Auth and Storage scope.',
      'Run data-dependent seed and backfill preflights against the authorized restore.',
      'Review bridge SQL and privileges separately; diagnostic bridges are not a deployment plan.',
      'Pass staging, RLS, application UAT and load tests before an approved Production change.',
    ],
  };
}

export function assertManifestMatches(actual, pinned) {
  if (JSON.stringify(actual) !== JSON.stringify(pinned)) {
    throw new Error('PTSAS rehearsal manifest differs. Review source and evidence before regenerating.');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] || '--check';
  if (!['--check', '--emit'].includes(mode)) throw new Error('Use --check or --emit.');
  const manifest = buildRehearsalManifest();
  if (mode === '--emit') {
    process.stdout.write(JSON.stringify(manifest, null, 2) + '\n');
  } else {
    assertManifestMatches(manifest, json(root, manifestPath));
    console.log(JSON.stringify({
      baseline: manifest.baseline_count, pending: manifest.pending_count,
      beforeOrAtHighWater: manifest.pending_at_or_before_high_water,
      historicalExceptions: manifest.historical_statement_exceptions.length,
      productionAuthorized: false,
    }));
  }
}


