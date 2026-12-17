import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Use only the standard, disposable local Supabase endpoint. Never accept arbitrary
// hosts, database names, connection options, credentials, or environment overrides.
const match = /^postgresql:\/\/postgres:postgres@127\.0\.0\.1:(\d{1,5})\/postgres$/.exec(
  process.env.ERP4_SYNTHETIC_MIGRATION_DB_URL || '',
);
if (process.env.ERP4_SYNTHETIC_MIGRATIONS_LOCAL_ONLY !== 'true' || !match
  || Number(match[1]) < 1 || Number(match[1]) > 65535) {
  throw new Error('An explicitly opted-in local Supabase PostgreSQL endpoint is required.');
}
const bin = process.env.ERP4_SYNTH_PG_BIN;
if (bin && !path.isAbsolute(bin)) throw new Error('PostgreSQL bin path must be absolute.');
const psql = bin ? path.join(bin, process.platform === 'win32' ? 'psql.exe' : 'psql') : 'psql';
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG[A-Z_]/i.test(key)));
Object.assign(env, { PGPASSWORD: 'postgres', PGCONNECT_TIMEOUT: '5', PGAPPNAME: 'erp4-synthetic-migrations' });
const database = 'erp4_synthetic_migrations_' + randomBytes(12).toString('hex');
function execute(db, sql, expectedError) {
  const result = spawnSync(psql, ['-h','127.0.0.1','-p',match[1],'-U','postgres','-d',db,
    '-X','-q','-v','ON_ERROR_STOP=1','-f','-'], {
    input: sql, encoding: 'utf8', env, windowsHide: true, timeout: 120000, maxBuffer: 4 * 1024 * 1024,
  });
  if (expectedError) {
    if (!result.error && result.status !== 0 && String(result.stderr).includes(expectedError)) return;
    throw new Error('Expected synthetic migration rejection was not observed.');
  }
  if (result.error || result.status !== 0) {
    throw new Error('Local synthetic PostgreSQL test failed: ' +
      String(result.stderr || result.error?.code || result.status).slice(0, 1000));
  }
}
const read = file => readFileSync(path.join(root, file), 'utf8');
let created = false;
try {
  execute('postgres', 'CREATE DATABASE ' + database + ';');
  created = true;
  for (const file of [
    'scripts/fixtures/ptsas-data-migrations-setup.sql',
    'supabase/migrations/20270109000000_boarding_room_history_baseline.sql',
    'supabase/migrations/20270320000000_tahfidz_quran_surah_catalog.sql',
    'scripts/fixtures/ptsas-data-migrations-assert.sql',
  ]) execute(database, read(file));
  execute(database, read('scripts/fixtures/ptsas-tahfidz-projection-setup.sql'));
  const projection = read('supabase/migrations/20270403000000_tahfidz_unique_memorization_leaderboard.sql');
  execute(database, "UPDATE public.tahfidz_records SET activity_type='Ziyadah' WHERE id=3;");
  execute(database, projection, 'Backfill leaderboard Tahfidz dihentikan');
  execute(database, "DO $$ BEGIN IF to_regclass('public.tahfidz_student_ayah_progress') IS NOT NULL THEN RAISE EXCEPTION 'Failed migration did not roll back'; END IF; END $$; UPDATE public.tahfidz_records SET activity_type='Murajaah' WHERE id=3;");
  execute(database, projection);
  execute(database, read('scripts/fixtures/ptsas-tahfidz-projection-assert.sql'));
  console.log('Synthetic room baseline, Quran catalog, and Tahfidz projection migrations passed.');
} finally {
  if (created) execute('postgres', 'DROP DATABASE ' + database + ';');
}
