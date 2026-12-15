import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const snapshot = JSON.parse(readFileSync('scripts/fixtures/ptsas-ledger-versions-2026-12-15.json', 'utf8'));
const files = readdirSync('supabase/migrations').filter((name) => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)).sort();
const source = new Map(files.map((name) => [name.slice(0, 14), name]));
const applied = new Set(snapshot.versions);
if (source.size !== files.length || applied.size !== snapshot.versions.length
  || snapshot.project_ref !== 'ptsasgdvgrbdtgyqieie' || [...applied].some((version) => !source.has(version))) {
  throw new Error('Invalid migration snapshot or source versions.');
}
const baseline = [...applied].sort();
const pending = [...source.keys()].filter((version) => !applied.has(version)).sort();
const highWater = baseline.at(-1);
const plan = {
  baseline: baseline.length, pending: pending.length, highWater,
  pendingAtOrBeforeHighWater: pending.filter((version) => version <= highWater).length,
};
if (process.argv.includes('--plan')) {
  console.log(JSON.stringify(plan));
  process.exit(0);
}

// This diagnostic only accepts the isolated Supabase CLI's default loopback URL.
// It must never be pointed at staging or Production.
const db = process.env.ERP4_DIAGNOSTIC_DB_URL || '';
if (process.env.ERP4_DIAGNOSTIC_LOCAL_ONLY !== 'true'
  || !/^postgresql:\/\/postgres:postgres@127\.0\.0\.1:\d+\/postgres$/.test(db)) {
  throw new Error('An explicitly opted-in local Supabase database is required.');
}
function psql(args) {
  return spawnSync('psql', [db, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], {
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, env: { ...process.env, PGCONNECT_TIMEOUT: '5' },
  });
}
function sqlError(result) {
  return String(result.stderr || result.error?.code || 'psql failed').split(/\r?\n/)
    .find((line) => line.includes('ERROR:'))?.replace(/\s+/g, ' ').slice(0, 300) || 'psql failed';
}
const state = psql(['-At', '-c', "SELECT count(*) || ':' || min(version) FROM supabase_migrations.schema_migrations"]);
if (state.status !== 0 || state.stdout.trim() !== '1:' + baseline[0]) {
  throw new Error('Reset the isolated local database to the first source migration before replay.');
}
const report = { ...plan, status: 'replayed', baselineApplied: 1, pendingApplied: 0 };
function apply(version) {
  const file = source.get(version);
  const run = psql(['-f', join('supabase/migrations', file)]);
  if (run.status !== 0) return sqlError(run);
  const name = file.slice(15, -4);
  const ledger = psql(['-c', "INSERT INTO supabase_migrations.schema_migrations(version,name) VALUES ('" + version + "','" + name + "')"]);
  return ledger.status === 0 ? null : sqlError(ledger);
}
for (const [phase, versions] of [['baseline', baseline.slice(1)], ['pending', pending]]) {
  for (const version of versions) {
    const error = apply(version);
    if (error) {
      Object.assign(report, { status: phase === 'baseline' ? 'baseline_unreproducible' : 'pending_replay_failed', phase, version, error });
      break;
    }
    if (phase === 'baseline') report.baselineApplied++;
    else report.pendingApplied++;
  }
  if (report.status !== 'replayed') break;
}
const output = JSON.stringify(report, null, 2);
console.log(output);
if (process.env.ERP4_DIAGNOSTIC_REPORT) writeFileSync(process.env.ERP4_DIAGNOSTIC_REPORT, output + '\n');
if (report.status !== 'replayed') console.log('::warning::Synthetic replay could not complete. This is not a Production restore.');
