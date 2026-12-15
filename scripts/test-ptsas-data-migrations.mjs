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
function execute(db, sql) {
  const result = spawnSync(psql, ['-h','127.0.0.1','-p',match[1],'-U','postgres','-d',db,
    '-X','-q','-v','ON_ERROR_STOP=1','-f','-'], {
    input: sql, encoding: 'utf8', env, windowsHide: true, timeout: 120000, maxBuffer: 4 * 1024 * 1024,
  });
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
  console.log('Synthetic room baseline and Quran catalog migrations passed.');
} finally {
  if (created) execute('postgres', 'DROP DATABASE ' + database + ';');
}
