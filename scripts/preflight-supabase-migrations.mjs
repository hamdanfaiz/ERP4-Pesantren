import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export const READ_ONLY_LEDGER_QUERY = `
BEGIN READ ONLY;
SELECT COALESCE(
  json_agg(json_build_object('version', version::text, 'name', name, 'statements', statements) ORDER BY version),
  '[]'::json
)::text
FROM supabase_migrations.schema_migrations;
COMMIT;
`;

const SUPABASE_STATUS_DB_URL_PATTERN = /^\s*(?:export\s+)?DB_URL=/;

const VERSION_PATTERN = /^\d{14}$/;
const MIGRATION_FILE_PATTERN = /^(\d{14})_(.+)\.sql$/;

// This migration was originally applied on staging before its unit/finance
// prerequisites existed in the timestamped chain. Its SQL is preserved byte for
// byte under the correct timestamp. During ledger reconciliation, the read-only
// preflight recognizes the old version only when its stored SQL exactly matches.
// `migration repair` records the replacement version without SQL metadata, so the
// replacement version is the only allowlisted exception for missing statements.
const MIGRATION_VERSION_ALIASES = Object.freeze([
  Object.freeze({
    from: '20261101015832',
    to: '20270214120000',
    name: 'tenant_reference_relationships',
  }),
  Object.freeze({
    from: '20261105070231',
    to: '20270302000000',
    name: 'academic_class_reference_pagination',
  }),
  Object.freeze({
    from: '20261106151606',
    to: '20270304000000',
    name: 'student_room_assignment_reference_locks',
  }),
  Object.freeze({
    // VQE recorded the already-applied HRIS account-scope migration with this
    // earlier timestamp. The preflight accepts it only when canonical SQL is
    // identical to the source migration; ledger repair remains a separate gate.
    from: '20261211024459',
    to: '20270413000000',
    name: 'hris_employee_account_scope',
  }),
  Object.freeze({
    from: '20261109145507',
    to: '20270320000000',
    name: 'tahfidz_quran_surah_catalog',
    // VQE applied the pre-idempotency form. Pin its exact canonical SQL so
    // the alias remains verifiable after moving the source to a unique version.
    legacyStatementsSha256: 'ee768ede73a8bd7f60f42b901e07af32fc4589e56e51f7fbba9d23f1777027d1',
  }),
  Object.freeze({
    from: '20261109145522',
    to: '20270327000000',
    name: 'tahfidz_persisted_leaderboard',
  }),
  Object.freeze({
    from: '20261109145534',
    to: '20270328000000',
    name: 'tahfidz_bulk_daily_target_write_api',
    // VQE's applied RPC predates the current source form. Accept only this exact
    // canonical statement fingerprint; later precision corrections stay pending.
    legacyStatementsSha256: '4e13ee19f25b18c1dd636ec6e0043aedf1906cbd3db50f9b597f2fdaeec89bbf',
  }),
  Object.freeze({
    from: '20270312000000',
    to: '20270329000000',
    name: 'tahfidz_target_decimal_precision',
  }),
  Object.freeze({
    from: '20270314000000',
    to: '20270321000000',
    name: 'cbt_tenant_settings_write_api',
  }),
  Object.freeze({
    from: '20270315000000',
    to: '20270322000000',
    name: 'cbt_admin_dashboard_summary',
  }),
  Object.freeze({
    from: '20270316000000',
    to: '20270323000000',
    name: 'cbt_admin_question_keyset_pages',
  }),
  Object.freeze({
    from: '20270317000000',
    to: '20270324000000',
    name: 'cbt_admin_student_roster_pages',
  }),
  Object.freeze({
    from: '20270318000000',
    to: '20270325000000',
    name: 'cbt_admin_assignment_pages',
  }),
  Object.freeze({
    from: '20270319000000',
    to: '20270326000000',
    name: 'cbt_admin_exam_pages',
  }),
]);

function hasEscapeStringPrefix(value) {
  return /(?:^|[^A-Za-z0-9_$])[Ee]$/.test(value);
}

export function splitSqlStatements(sql) {
  const source = String(sql ?? '').replace(/\r\n/g, '\n');
  const statements = [];
  let buffer = '';
  let index = 0;
  let state = 'normal';
  let blockDepth = 0;
  let dollarDelimiter = '';
  let escapeString = false;

  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];
    if (state === 'normal') {
      if (character === "'") {
        escapeString = hasEscapeStringPrefix(buffer);
        state = 'single-quoted';
        buffer += character;
        index += 1;
        continue;
      }
      if (character === '"') {
        state = 'double-quoted';
        buffer += character;
        index += 1;
        continue;
      }
      if (character === '-' && next === '-') {
        state = 'line-comment';
        buffer += character + next;
        index += 2;
        continue;
      }
      if (character === '/' && next === '*') {
        state = 'block-comment';
        blockDepth = 1;
        buffer += character + next;
        index += 2;
        continue;
      }
      if (character === '$') {
        const match = source.slice(index).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
        if (match) {
          dollarDelimiter = match[0];
          state = 'dollar-quoted';
          buffer += dollarDelimiter;
          index += dollarDelimiter.length;
          continue;
        }
      }
      if (character === ';') {
        if (buffer.trim()) statements.push(buffer.trim());
        buffer = '';
        index += 1;
        continue;
      }
      buffer += character;
      index += 1;
      continue;
    }
    if (state === 'single-quoted') {
      buffer += character;
      index += 1;
      if (escapeString && character === '\\' && index < source.length) {
        buffer += source[index];
        index += 1;
      } else if (character === "'" && next === "'") {
        buffer += next;
        index += 1;
      } else if (character === "'") {
        state = 'normal';
      }
      continue;
    }
    if (state === 'double-quoted') {
      buffer += character;
      index += 1;
      if (character === '"' && next === '"') {
        buffer += next;
        index += 1;
      } else if (character === '"') {
        state = 'normal';
      }
      continue;
    }
    if (state === 'line-comment') {
      buffer += character;
      index += 1;
      if (character === '\n') state = 'normal';
      continue;
    }
    if (state === 'block-comment') {
      if (character === '/' && next === '*') {
        blockDepth += 1;
        buffer += character + next;
        index += 2;
      } else if (character === '*' && next === '/') {
        blockDepth -= 1;
        buffer += character + next;
        index += 2;
        if (blockDepth === 0) state = 'normal';
      } else {
        buffer += character;
        index += 1;
      }
      continue;
    }
    if (state === 'dollar-quoted') {
      if (source.startsWith(dollarDelimiter, index)) {
        buffer += dollarDelimiter;
        index += dollarDelimiter.length;
        state = 'normal';
      } else {
        buffer += character;
        index += 1;
      }
    }
  }

  if (['single-quoted', 'double-quoted', 'block-comment', 'dollar-quoted'].includes(state)) {
    throw new Error('SQL migration memiliki quote atau komentar yang tidak ditutup.');
  }
  if (buffer.trim()) statements.push(buffer.trim());
  return statements;
}

export function canonicalizeSqlStatement(sql) {
  const source = String(sql ?? '').replace(/\r\n/g, '\n');
  let output = '';
  let index = 0;
  let state = 'normal';
  let pendingSpace = false;
  let blockDepth = 0;
  let escapeString = false;

  const append = (value) => {
    if (pendingSpace && output && !output.endsWith(' ')) output += ' ';
    output += value;
    pendingSpace = false;
  };

  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];
    if (state === 'normal') {
      if (/\s/.test(character)) {
        pendingSpace = true;
        index += 1;
        continue;
      }
      if (character === '-' && next === '-') {
        state = 'line-comment';
        pendingSpace = true;
        index += 2;
        continue;
      }
      if (character === '/' && next === '*') {
        state = 'block-comment';
        blockDepth = 1;
        pendingSpace = true;
        index += 2;
        continue;
      }
      if (character === '$') {
        const match = source.slice(index).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
        if (match) {
          const delimiter = match[0];
          const closingIndex = source.indexOf(delimiter, index + delimiter.length);
          if (closingIndex < 0) throw new Error('SQL migration memiliki dollar-quote yang tidak ditutup.');
          append(source.slice(index, closingIndex + delimiter.length));
          index = closingIndex + delimiter.length;
          continue;
        }
      }
      if (character === "'") {
        escapeString = hasEscapeStringPrefix(output);
        state = 'single-quoted';
        append(character);
        index += 1;
        continue;
      }
      if (character === '"') {
        state = 'double-quoted';
        append(character);
        index += 1;
        continue;
      }
      append(character);
      index += 1;
      continue;
    }
    if (state === 'single-quoted') {
      output += character;
      index += 1;
      if (escapeString && character === '\\' && index < source.length) {
        output += source[index];
        index += 1;
      } else if (character === "'" && next === "'") {
        output += next;
        index += 1;
      } else if (character === "'") {
        state = 'normal';
      }
      continue;
    }
    if (state === 'double-quoted') {
      output += character;
      index += 1;
      if (character === '"' && next === '"') {
        output += next;
        index += 1;
      } else if (character === '"') {
        state = 'normal';
      }
      continue;
    }
    if (state === 'line-comment') {
      index += 1;
      if (character === '\n') state = 'normal';
      continue;
    }
    if (state === 'block-comment') {
      if (character === '/' && next === '*') {
        blockDepth += 1;
        index += 2;
      } else if (character === '*' && next === '/') {
        blockDepth -= 1;
        index += 2;
        if (blockDepth === 0) state = 'normal';
      } else {
        index += 1;
      }
    }
  }

  if (['single-quoted', 'double-quoted', 'block-comment'].includes(state)) {
    throw new Error('SQL migration memiliki quote atau komentar yang tidak ditutup.');
  }
  return output.trim();
}

export function canonicalizeMigrationStatements(sql) {
  return splitSqlStatements(sql).map(canonicalizeSqlStatement).filter(Boolean);
}

function canonicalizeAppliedStatements(statements) {
  return statements.flatMap((statement) => {
    if (typeof statement !== 'string') return [null];
    const parsed = canonicalizeMigrationStatements(statement);
    return parsed.length > 0 ? parsed : [''];
  });
}

function statementFingerprint(statements) {
  return createHash('sha256').update(JSON.stringify(statements)).digest('hex');
}

export function listLocalMigrations(fileNames, readMigrationSql = null) {
  const sqlFiles = fileNames.filter((fileName) => fileName.toLowerCase().endsWith('.sql'));
  const migrations = sqlFiles.map((fileName) => {
    const match = MIGRATION_FILE_PATTERN.exec(fileName);
    if (!match) throw new Error(`Nama migration tidak mengikuti format Supabase: ${fileName}`);
    const migration = { version: match[1], fileName };
    if (typeof readMigrationSql === 'function') {
      migration.statements = canonicalizeMigrationStatements(readMigrationSql(fileName));
    }
    return migration;
  }).sort((left, right) => left.version.localeCompare(right.version));

  const seen = new Set();
  for (const migration of migrations) {
    if (seen.has(migration.version)) {
      throw new Error(`Versi migration lokal duplikat: ${migration.version}`);
    }
    seen.add(migration.version);
  }

  if (migrations.length === 0) throw new Error('Tidak ada file migration SQL di supabase/migrations.');
  return migrations;
}

export function parseAppliedMigrationsOutput(output) {
  let rows;
  try {
    rows = JSON.parse(String(output || '').trim());
  } catch {
    throw new Error('Respons ledger migrasi Supabase bukan JSON yang valid.');
  }
  if (!Array.isArray(rows)) throw new Error('Respons ledger migrasi Supabase harus berupa daftar.');
  return rows.map((row) => ({
    version: typeof row?.version === 'string' ? row.version.trim() : '',
    name: typeof row?.name === 'string' ? row.name.trim() : null,
    statements: Array.isArray(row?.statements)
      ? canonicalizeAppliedStatements(row.statements)
      : null,
  }));
}

export function compareMigrationVersions(migrations, appliedMigrations) {
  const aliasesByOldVersion = new Map(MIGRATION_VERSION_ALIASES.map((alias) => [alias.from, alias]));
  const aliasesByNewVersion = new Map(MIGRATION_VERSION_ALIASES.map((alias) => [alias.to, alias]));
  const applied = appliedMigrations.map((row) => typeof row === 'string'
    ? { version: row.trim(), name: null, statements: null }
    : {
      version: typeof row?.version === 'string' ? row.version.trim() : '',
      name: typeof row?.name === 'string' ? row.name.trim() : null,
      statements: Array.isArray(row?.statements)
        ? canonicalizeAppliedStatements(row.statements)
        : null,
  }).map((row) => {
    const oldAlias = aliasesByOldVersion.get(row.version);
    const targetAlias = aliasesByNewVersion.get(row.version);
    // These aliases describe one staging ledger lineage, not a global rewrite
    // for every Supabase environment. Preserve the source migration when a
    // production row at the same timestamp has its canonical source name.
    const alias = oldAlias && row.name === oldAlias.name
      ? oldAlias
      : targetAlias && row.name === null
        ? targetAlias
        : null;
    return {
      ...row,
      ledgerVersion: row.version,
      version: alias?.from === row.version ? alias.to : row.version,
      alias,
    };
  });
  const appliedVersions = applied.map(({ version }) => version);
  const invalidApplied = appliedVersions.filter((version) => !VERSION_PATTERN.test(version));
  if (invalidApplied.length > 0) {
    throw new Error(`Ledger berisi versi migration yang tidak valid: ${invalidApplied.join(', ')}`);
  }

  const appliedSet = new Set(appliedVersions);
  if (appliedSet.size !== appliedVersions.length) throw new Error('Ledger berisi versi migration duplikat.');

  const localByVersion = new Map(migrations.map((migration) => [migration.version, migration]));
  const unknownApplied = appliedVersions.filter((version) => !localByVersion.has(version)).sort();
  const nameMismatches = applied.flatMap((row) => {
    const local = localByVersion.get(row.version);
    if (!local) return [];
    const expectedName = local.fileName.replace(/^\d{14}_/, '').replace(/\.sql$/i, '');
    if (row.name === expectedName) return [];
    if (row.alias && row.version === row.alias.to && row.name === null) return [];
    return [{ version: row.version, appliedName: row.name, expectedName, fileName: local.fileName }];
  });
  const statementMismatches = applied.flatMap((row) => {
    const local = localByVersion.get(row.version);
    if (!local || !Array.isArray(local.statements)) return [];
    const actual = row.statements;
    if (row.alias && row.ledgerVersion === row.alias.to
      && (!Array.isArray(actual) || actual.length === 0
        || actual.some((statement) => typeof statement !== 'string' || statement.length === 0))) {
      return [];
    }
    if (!Array.isArray(actual) || actual.some((statement) => typeof statement !== 'string' || statement.length === 0)) {
      return [{ version: row.version, reason: 'missing', expectedCount: local.statements.length }];
    }
    if (row.alias?.legacyStatementsSha256
      && row.ledgerVersion === row.alias.from
      && row.name === row.alias.name
      && statementFingerprint(actual) === row.alias.legacyStatementsSha256) {
      return [];
    }
    const firstMismatch = local.statements.findIndex((statement, index) => statement !== actual[index]);
    if (firstMismatch < 0 && local.statements.length === actual.length) return [];
    return [{
      version: row.version,
      reason: 'different',
      expectedCount: local.statements.length,
      appliedCount: actual.length,
      firstMismatch: firstMismatch >= 0 ? firstMismatch + 1 : null,
    }];
  });
  const latestAppliedVersion = [...appliedVersions].sort().at(-1) || null;
  const pending = migrations.filter((migration) => !appliedSet.has(migration.version));
  const migrationAliasesPendingRepair = applied
    .filter((row) => row.alias && row.ledgerVersion === row.alias.from)
    .map((row) => ({ from: row.alias.from, to: row.alias.to, name: row.alias.name }));
  const repairedMigrationAliases = applied
    .filter((row) => row.alias && row.ledgerVersion === row.alias.to
      && (!Array.isArray(row.statements) || row.statements.length === 0
        || row.statements.some((statement) => typeof statement !== 'string' || statement.length === 0)))
    .map((row) => ({ version: row.alias.to, name: row.alias.name }));
  const validatedMigrationAliases = applied
    .filter((row) => row.alias && row.ledgerVersion === row.alias.from
      && !statementMismatches.some((mismatch) => mismatch.version === row.version)
      && !nameMismatches.some((mismatch) => mismatch.version === row.version))
    .map((row) => ({ from: row.alias.from, to: row.alias.to, name: row.alias.name }));
  const outOfOrderPending = latestAppliedVersion
    ? pending.filter((migration) => migration.version < latestAppliedVersion)
    : [];

  return {
    localCount: migrations.length,
    appliedCount: applied.length,
    latestLocalVersion: migrations.at(-1)?.version || null,
    latestAppliedVersion,
    pending,
    unknownApplied,
    outOfOrderPending,
    nameMismatches,
    statementMismatches,
    migrationAliasesPendingRepair,
    repairedMigrationAliases,
    validatedMigrationAliases,
    canContinueToStagingReview: unknownApplied.length === 0
      && outOfOrderPending.length === 0
      && migrationAliasesPendingRepair.length === 0
      && nameMismatches.length === 0
      && statementMismatches.length === 0,
  };
}

export function psqlEnvironmentFromDatabaseUrl(databaseUrl) {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('SUPABASE_DB_URL bukan URL PostgreSQL yang valid.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('SUPABASE_DB_URL harus menggunakan protokol postgres atau postgresql.');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(host);
  const requestedSslMode = parsed.searchParams.get('sslmode');
  const sslMode = requestedSslMode || (isLocalHost ? 'disable' : 'require');
  const allowedSslModes = isLocalHost
    ? ['disable', 'require', 'verify-ca', 'verify-full']
    : ['require', 'verify-ca', 'verify-full'];

  if (!allowedSslModes.includes(sslMode)) {
    throw new Error('Koneksi Supabase jarak jauh harus memakai SSL mode require, verify-ca, atau verify-full.');
  }

  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const username = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);
  if (!host || !database || !username || !password) {
    throw new Error('SUPABASE_DB_URL harus memuat host, database, username, dan password.');
  }

  return {
    PGHOST: host,
    PGPORT: parsed.port || '5432',
    PGDATABASE: database,
    PGUSER: username,
    PGPASSWORD: password,
    PGSSLMODE: sslMode,
    PGOPTIONS: '-c default_transaction_read_only=on',
    PGAPPNAME: 'erp4-readonly-migration-preflight',
  };
}

export function databaseUrlFromSupabaseStatus(statusOutput) {
  const line = statusOutput.split(/\r?\n/).find((item) => SUPABASE_STATUS_DB_URL_PATTERN.test(item));
  if (!line) throw new Error('Supabase CLI tidak memberikan DB_URL pada status lokal.');
  const databaseUrl = line
    .replace(/^\s*(?:export\s+)?DB_URL=/, '')
    .trim()
    .replace(/^['"]|['"]$/g, '');
  if (!databaseUrl.startsWith('postgresql://') && !databaseUrl.startsWith('postgres://')) {
    throw new Error('Supabase CLI memberikan DB_URL lokal yang tidak valid.');
  }
  return databaseUrl;
}

function localDatabaseUrl() {
  const output = execFileSync('supabase', ['status', '-o', 'env'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 1024 * 1024,
  });
  return databaseUrlFromSupabaseStatus(output);
}

function getRepoRoot() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

export function databaseUrlFromEnvironment(env = process.env) {
  // Prefer the configured pooler for local IPv4 networks; direct database hosts may be IPv6-only.
  return env.SUPABASE_DB_POOLER_URL || env.SUPABASE_DB_URL || '';
}

export function assertDatabaseTargetMatchesEnvironment(databaseUrl, env = process.env) {
  const projectRef = String(env.SUPABASE_PROJECT_REF || '').trim().toLowerCase();
  const apiUrl = String(env.SUPABASE_URL || '').trim();
  if (!/^[a-z0-9]{20}$/.test(projectRef) || !apiUrl) {
    throw new Error('Target database tidak dapat diverifikasi; set SUPABASE_PROJECT_REF dan SUPABASE_URL.');
  }

  let api;
  let database;
  try {
    api = new URL(apiUrl);
    database = new URL(databaseUrl);
  } catch {
    throw new Error('Target database tidak dapat diverifikasi dari konfigurasi Supabase.');
  }

  if (api.protocol !== 'https:' || api.hostname.toLowerCase() !== `${projectRef}.supabase.co`) {
    throw new Error('SUPABASE_PROJECT_REF tidak cocok dengan SUPABASE_URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(database.protocol)) {
    throw new Error('URL target bukan koneksi PostgreSQL; preflight dihentikan.');
  }

  const host = database.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const username = decodeURIComponent(database.username);
  const directProjectRef = host.match(/^db\.([a-z0-9]{20})\.supabase\.co$/)?.[1];
  const poolerProjectRef = host.endsWith('.pooler.supabase.com')
    ? username.match(/^postgres\.([a-z0-9]{20})$/)?.[1]
    : null;
  const databaseProjectRef = directProjectRef || poolerProjectRef;

  if (!databaseProjectRef || databaseProjectRef !== projectRef) {
    throw new Error('URL database tidak cocok dengan SUPABASE_PROJECT_REF; preflight dihentikan.');
  }
  return projectRef;
}

function readAppliedMigrations(databaseUrl) {
  const result = execFileSync('psql', [
    '-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1', '-c', READ_ONLY_LEDGER_QUERY,
  ], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, ...psqlEnvironmentFromDatabaseUrl(databaseUrl) },
  });
  return parseAppliedMigrationsOutput(result);
}

export function formatReport(report) {
  const lines = [
    'Preflight ledger Supabase — hanya baca; tidak menerapkan migration.',
    `File migration lokal: ${report.localCount}`,
    `Versi tercatat di database: ${report.appliedCount}`,
    `Versi terakhir lokal: ${report.latestLocalVersion}`,
    `Versi terakhir database: ${report.latestAppliedVersion || '(belum ada)'}`,
  ];

  if (report.unknownApplied.length > 0) {
    lines.push(`HENTIKAN: versi database tidak ditemukan di repository: ${report.unknownApplied.join(', ')}`);
  }
  if (report.outOfOrderPending.length > 0) {
    lines.push('HENTIKAN: ada migration lokal yang lebih lama dari versi terakhir database dan belum tercatat:');
    for (const migration of report.outOfOrderPending) {
      lines.push(`  ${migration.version}  ${migration.fileName}`);
    }
  }
  if (report.migrationAliasesPendingRepair.length > 0) {
    lines.push('HENTIKAN: riwayat migrasi staging masih memakai versi lama; cocokkan SQL lalu rekonsiliasi ledger sebelum db push:');
    for (const alias of report.validatedMigrationAliases) {
      lines.push(`  SQL cocok persis: ${alias.from} → ${alias.to}  ${alias.name}`);
    }
    for (const alias of report.migrationAliasesPendingRepair) {
      lines.push(`  ${alias.from} → ${alias.to}  ${alias.name}`);
    }
  }
  if (report.repairedMigrationAliases.length > 0) {
    lines.push('Riwayat migrasi berikut telah direkonsiliasi dengan migration repair; SQL tidak dijalankan ulang:');
    for (const alias of report.repairedMigrationAliases) {
      lines.push(`  ${alias.version}  ${alias.name}`);
    }
  }
  if (report.nameMismatches.length > 0) {
    lines.push('HENTIKAN: nama migration pada ledger kosong atau berbeda dari nama file repository:');
    for (const mismatch of report.nameMismatches) {
      lines.push(`  ${mismatch.version}  ledger=${mismatch.appliedName ?? '(kosong)'}  repository=${mismatch.expectedName}`);
    }
  }
  if (report.statementMismatches.length > 0) {
    lines.push('HENTIKAN: statement SQL pada ledger kosong atau berbeda dari file migration repository:');
    for (const mismatch of report.statementMismatches) {
      if (mismatch.reason === 'missing') {
        lines.push(`  ${mismatch.version}  ledger=(metadata statements kosong)  repository=${mismatch.expectedCount} statements`);
      } else {
        lines.push(`  ${mismatch.version}  repository=${mismatch.expectedCount} statements  ledger=${mismatch.appliedCount} statements  statement pertama berbeda=${mismatch.firstMismatch ?? '(jumlah berbeda)'}`);
      }
    }
  }

  if (report.pending.length > 0) {
    lines.push(`Migration yang belum tercatat (${report.pending.length}):`);
    for (const migration of report.pending) {
      lines.push(`  ${migration.version}  ${migration.fileName}`);
    }
    lines.push('Daftar ini hanya laporan; belum ada perubahan database.');
  }
  if (!report.canContinueToStagingReview) {
    lines.push('Rekonsiliasi versi, nama, dan isi SQL migration sebelum membuat rencana staging.');
  } else if (report.pending.length === 0) {
    lines.push('Ledger dan repository selaras; tetap lakukan staging/backup review sebelum rilis.');
  }
  return lines.join('\n');
}

function printReport(report) {
  console.log(formatReport(report));
}

export function main({ env = process.env, repoRoot = getRepoRoot(), useLocalStack = process.argv.includes('--local') } = {}) {
  try {
    const databaseUrl = useLocalStack ? localDatabaseUrl() : databaseUrlFromEnvironment(env);
    if (!databaseUrl) {
      console.error('Atur SUPABASE_DB_POOLER_URL atau SUPABASE_DB_URL pada environment untuk database target. Nilainya tidak akan dicetak.');
      return 2;
    }
    if (!useLocalStack) assertDatabaseTargetMatchesEnvironment(databaseUrl, env);

    const migrationDirectory = path.join(repoRoot, 'supabase', 'migrations');
    const migrations = listLocalMigrations(
      readdirSync(migrationDirectory),
      (fileName) => readFileSync(path.join(migrationDirectory, fileName), 'utf8'),
    );
    const appliedMigrations = readAppliedMigrations(databaseUrl);
    const report = compareMigrationVersions(migrations, appliedMigrations);
    printReport(report);
    return report.canContinueToStagingReview ? 0 : 2;
  } catch (error) {
    console.error('Preflight gagal. Pastikan psql tersedia, URL benar, dan akun hanya diberi akses baca metadata migration. Kredensial tidak ditampilkan.');
    if (error?.code) console.error(`Kode kegagalan: ${error.code}`);
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  dotenv.config({ path: path.join(getRepoRoot(), '.env') });
  process.exitCode = main();
}
