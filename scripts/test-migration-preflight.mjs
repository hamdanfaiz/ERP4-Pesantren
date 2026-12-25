Warning: truncated output (original token count: 13154)
Total output lines: 834

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  compareMigrationVersions,
  canonicalizeMigrationStatements,
  canonicalizeSqlStatement,
  databaseUrlFromSupabaseStatus,
  databaseUrlFromEnvironment,
  assertDatabaseTargetMatchesEnvironment,
  formatReport,
  listLocalMigrations,
  parseAppliedMigrationsOutput,
  psqlEnvironmentFromDatabaseUrl,
  READ_ONLY_LEDGER_QUERY,
  splitSqlStatements,
} from './preflight-supabase-migrations.mjs';

assert.equal(databaseUrlFromEnvironment({
  SUPABASE_DB_URL: 'postgresql://direct.example.invalid/postgres',
  SUPABASE_DB_POOLER_URL: 'postgresql://pooler.example.invalid/postgres',
}), 'postgresql://pooler.example.invalid/postgres');
assert.equal(
  databaseUrlFromEnvironment({ SUPABASE_DB_URL: 'postgresql://direct.example.invalid/postgres' }),
  'postgresql://direct.example.invalid/postgres'
);
assert.equal(databaseUrlFromEnvironment({}), '');

const stagingRef = 'vqemuyzveuirlkvdggjd';
const stagingEnvironment = {
  SUPABASE_PROJECT_REF: stagingRef,
  SUPABASE_URL: `https://${stagingRef}.supabase.co`,
};
assert.equal(assertDatabaseTargetMatchesEnvironment(
  `postgresql://postgres.${stagingRef}:placeholder@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres`,
  stagingEnvironment,
), stagingRef);
assert.throws(
  () => assertDatabaseTargetMatchesEnvironment(
    `https://postgres.${stagingRef}:placeholder@db.${stagingRef}.supabase.co/postgres`,
    stagingEnvironment,
  ),
  /bukan koneksi PostgreSQL/,
);
assert.equal(assertDatabaseTargetMatchesEnvironment(
  `postgresql://postgres:placeholder@db.${stagingRef}.supabase.co:5432/postgres`,
  stagingEnvironment,
), stagingRef);
assert.throws(
  () => assertDatabaseTargetMatchesEnvironment(
    'postgresql://postgres.ptsasgdvgrbdtgyqieie:placeholder@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres',
    stagingEnvironment,
  ),
  /tidak cocok/,
);
assert.throws(
  () => assertDatabaseTargetMatchesEnvironment(
    'postgresql://postgres:placeholder@db.ptsasgdvgrbdtgyqieie.supabase.co:5432/postgres',
    stagingEnvironment,
  ),
  /tidak cocok/,
);
assert.throws(
  () => assertDatabaseTargetMatchesEnvironment(
    `postgresql://postgres.${stagingRef}:placeholder@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres`,
    { SUPABASE_URL: `https://${stagingRef}.supabase.co` },
  ),
  /tidak dapat diverifikasi/,
);

const local = listLocalMigrations([
  '20270102000000_guardians.sql',
  '20270101000000_profiles.sql',
  'README.md',
]);
assert.deepEqual(local.map(({ version }) => version), ['20270101000000', '20270102000000']);

assert.throws(
  () => listLocalMigrations(['20270101000000_first.sql', '20270101000000_second.sql']),
  /duplikat/
);
assert.throws(() => listLocalMigrations(['bad-name.sql']), /format Supabase/);

const sqlWithQuotedSemicolons = [
  '-- migration comment',
  'CREATE FUNCTION example() RETURNS text AS $body$',
  "BEGIN RETURN 'semicolon; and  spaces'; END;",
  '$body$ LANGUAGE plpgsql;',
  "INSERT INTO example_table(value) VALUES ('inside; a literal');",
].join('\n');
assert.equal(splitSqlStatements(sqlWithQuotedSemicolons).length, 2);
assert.equal(canonicalizeMigrationStatements(sqlWithQuotedSemicolons).length, 2);
assert.equal(
  canonicalizeSqlStatement('SELECT value /* old comment */ FROM records'),
  canonicalizeSqlStatement('SELECT value /* changed comment */ FROM records')
);
assert.notEqual(
  canonicalizeSqlStatement("SELECT 'two  spaces'"),
  canonicalizeSqlStatement("SELECT 'two spaces'")
);
assert.equal(
  canonicalizeSqlStatement('SELECT /* old */\n value FROM records'),
  canonicalizeSqlStatement('SELECT value FROM records')
);
assert.equal(
  canonicalizeSqlStatement('SELECT $body$-- still text;\n$body$'),
  'SELECT $body$-- still text;\n$body$'
);

const sourceMigrationsUrl = new URL('../supabase/migrations/', import.meta.url);
const sourceMigrationsWithSql = listLocalMigrations(
  readdirSync(sourceMigrationsUrl),
  (fileName) => readFileSync(new URL(fileName, sourceMigrationsUrl), 'utf8')
);
assert.ok(sourceMigrationsWithSql.length >= 178);
const cooperativeReplayMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270416000000_cooperative_sale_replay_guard.sql');
assert(cooperativeReplayMigration, 'Cooperative sale replay must be fixed by a forward-only migration.');
assert.match(cooperativeReplayMigration.statements.join('\n'), /FULL OUTER JOIN\s*\(\s*SELECT product_id, quantity\s+FROM public\.cooperative_sale_items\s+WHERE tenant_id=p_tenant_id AND sale_id=v_existing_sale\.id/i);
assert.match(cooperativeReplayMigration.statements.join('\n'), /wallet_id IS DISTINCT FROM p_wallet_id/i);
assert.match(cooperativeReplayMigration.statements.join('\n'), /REVOKE ALL ON FUNCTION public\.checkout_cooperative_wallet_sale_pre_wallet_guard[\s\S]*FROM PUBLIC,anon,authenticated,service_role/i);
const donationGuardPrivilegeMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270414000000_donation_guard_service_role_revoke.sql');
assert(donationGuardPrivilegeMigration, 'Donation guard service_role access must be revoked by a forward-only migration.');
assert.match(donationGuardPrivilegeMigration.statements.join('\n'), /REVOKE ALL ON FUNCTION public\.assert_donation_admin\(UUID,UUID\) FROM PUBLIC,anon,authenticated,service_role;?/i);
const ppdbInterviewScheduleMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270415000000_ppdb_interview_schedule.sql');
assert(ppdbInterviewScheduleMigration, 'PPDB interview scheduling must use a forward-only migration after the current source ledger.');
assert.match(ppdbInterviewScheduleMigration.statements.join('\n'), /ALTER TABLE public\.ppdb_interview_appointments ENABLE ROW LEVEL SECURITY/i);
assert.match(ppdbInterviewScheduleMigration.statements.join('\n'), /ALTER TABLE public\.ppdb_interview_appointments FORCE ROW LEVEL SECURITY/i);
assert.match(ppdbInterviewScheduleMigration.statements.join('\n'), /REVOKE ALL ON TABLE public\.ppdb_interview_appointments, public\.ppdb_interview_appointment_events FROM PUBLIC, anon, authenticated/i);
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270404010000_crm_broadcast_idempotency.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270308000000_academic_class_unit_admin_role_baseline.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270403000000_tahfidz_unique_memorization_leaderboard.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270404000000_tahfidz_unique_ayah_projection_indexes.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270407000000_hris_shift_scheduling.sql'));
const roleCeilingMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270409000000_rbac_role_module_ceiling.sql');
assert(roleCeilingMigration, 'Database module access must enforce the same role ceiling as the application.');
assert.match(roleCeilingMigration.statements.join('\n'), /CREATE OR REPLACE FUNCTION private\.has_module_access\(p_module TEXT\)/i);
assert.match(roleCeilingMigration.statements.join('\n'), /IF NOT \(p_module\s*=\s*ANY\(v_role_modules\)\) THEN/);
const pegawaiRoleMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270410000000_pegawai_operational_rbac.sql');
assert(pegawaiRoleMigration, 'Operational staff role requires a dedicated, versioned database migration.');
assert.match(pegawaiRoleMigration.statements.join('\n'), /CHECK \(role IN \([^)]*'Pegawai'[^)]*\)\)/i);
assert.match(pegawaiRoleMigration.statements.join('\n'), /WHEN 'Pegawai' THEN 'pegawai'/i);
assert.match(pegawaiRoleMigration.statements.join('\n'), /CREATE OR REPLACE FUNCTION private\.has_module_access\(p_module TEXT\)/i);
const pegawaiRoleSql = pegawaiRoleMigration.statements.join('\n');
assert.match(pegawaiRoleSql, /WHEN 'pegawai' THEN\s+v_role_modules := ARRAY\[[^\]]*'hris'[^\]]*'cooperative'[^\]]*'laundry'[^\]]*'donation'[^\]]*\]/i);
assert.match(pegawaiRoleSql, /IF v_role = 'pegawai' THEN\s+RETURN v_permissions \? p_module\s+AND jsonb_typeof\(v_permissions -> p_module\) = 'boolean'\s+AND \(v_permissions ->> p_module\) = 'true'/i);
const pegawaiRolePgtap = readFileSync(new URL('../supabase/tests/pegawai_operational_rbac.test.sql', import.meta.url), 'utf8');
assert.match(pegawaiRolePgtap, /SELECT plan\(70\)/);
assert.match(pegawaiRolePgtap, /assert_tenant_laundry_admin[\s\S]*Laundry mutation guard denies Pegawai/);
assert.match(pegawaiRolePgtap, /assert_cooperative_actor[\s\S]*Cooperative mutation guard denies Pegawai/);
assert.match(pegawaiRolePgtap, /assert_donation_admin[\s\S]*Donation mutation guard denies Pegawai/);
assert.match(pegawaiRolePgtap, /hris_assert_admin[\s\S]*HRIS guard denies Pegawai[\s\S]*hris_assert_admin[\s\S]*HRIS guard accepts an explicitly assigned Pegawai/);
assert.match(pegawaiRolePgtap, /Pegawai cannot use finance-requiring wallet operations/);
assert.match(pegawaiRolePgtap, /Cooperative guard rejects a null module grant[\s\S]*Donation guard rejects a non-boolean module grant/);
assert.match(pegawaiRolePgtap, /has_function_privilege\('anon', 'public\.assert_cooperative_actor\(uuid,uuid,boolean\)', 'EXECUTE'\)/i);
assert.match(pegawaiRolePgtap, /has_function_privilege\('anon', 'public\.assert_donation_admin\(uuid,uuid\)', 'EXECUTE'\)/i);
assert.match(pegawaiRolePgtap, /has_function_privilege\('authenticated', 'private\.has_module_access\(text\)', 'EXECUTE'\)/i);
const operationalAdminGuardMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270411000000_align_operational_admin_module_guards.sql');
assert(operationalAdminGuardMigration, 'Admin/SuperAdmin module guard fixes require a new versioned migration.');
const operationalAdminGuardSql = operationalAdminGuardMigration.statements.join('\n');
assert.match(operationalAdminGuardSql, /CREATE OR REPLACE FUNCTION public\.assert_tenant_laundry_admin/);
assert.match(operationalAdminGuardSql, /v_role='super_admin'[\s\S]*RETURN;[\s\S]*v_role='pegawai'[\s\S]*jsonb_typeof\(v_permissions->'laundry'\) IS DISTINCT FROM 'boolean'/);
assert.match(operationalAdminGuardSql, /CREATE OR REPLACE FUNCTION public\.assert_facility_booking_admin[\s\S]*v_role <> 'super_admin'[\s\S]*COALESCE\(v_permissions \? 'ga',FALSE\)[\s\S]*COALESCE\(v_permissions \? 'boarding',FALSE\)/);
assert.match(pegawaiRolePgtap, /explicit JSON null override[\s\S]*non-boolean override[\s\S]*explicit boolean denial[\s\S]*SuperAdmin baseline bypasses tenant module overrides/);
const superAdminModuleGuardMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270412000000_align_superadmin_operational_module_guards.sql');
assert(superAdminModuleGuardMigration, 'SuperAdmin module override consistency requires a new forward-only migration.');
const superAdminModuleGuardSql = superAdminModuleGuardMigration.statements.join('\n');
assert.match(superAdminModuleGuardSql, /to_regprocedure\(patch\.function_signature\)/);
assert.match(superAdminModuleGuardSql, /match_count <> 1[\s\S]*USING ERRCODE = '55000'/);
assert.match(superAdminModuleGuardSql, /pg_get_functiondef\(function_oid\)[\s\S]*new_match_count <> 1[\s\S]*USING ERRCODE = '55000'/);
const superAdminGuardFunctions = [
  'manage_healthcare_record(uuid,uuid,jsonb)',
  'create_healthcare_visit(uuid,uuid,jsonb)',
  'create_healthcare_medicine(uuid,uuid,jsonb)',
  'adjust_healthcare_stock(uuid,uuid,uuid,integer,text,uuid)',
  'import_legacy_healthcare(uuid,uuid,text,jsonb)',
  'manage_ga_facility(uuid,uuid,jsonb)',
  'manage_ga_inventory_item_with_legacy_code(uuid,uuid,jsonb)',
  'adjust_ga_inventory_stock(uuid,uuid,uuid,integer,text,uuid)',
  'import_legacy_ga_assets(uuid,uuid,text,jsonb)',
  'manage_ga_inventory_item(uuid,uuid,jsonb)',
  'assert_marketplace_writer(uuid,uuid)',
  'manage_marketplace_product_pre_payload_guard(uuid,uuid,jsonb)',
  'adjust_marketplace_stock_pre_payload_guard(uuid,uuid,uuid,integer,t…7154 tokens truncated….tenant_reference_items (id text PRIMARY KEY)'],
}]);
assert.equal(changedTenantReferenceAlias.statementMismatches.length, 1);
assert.equal(changedTenantReferenceAlias.canContinueToStagingReview, false);

const repairedTenantReferenceAlias = compareMigrationVersions([tenantReferenceMigration], [{
  version: '20270214120000',
  name: null,
  statements: null,
}]);
assert.equal(repairedTenantReferenceAlias.unknownApplied.length, 0);
assert.equal(repairedTenantReferenceAlias.nameMismatches.length, 0);
assert.equal(repairedTenantReferenceAlias.statementMismatches.length, 0);
assert.deepEqual(repairedTenantReferenceAlias.repairedMigrationAliases, [{
  version: '20270214120000', name: 'tenant_reference_relationships',
}]);
assert.equal(repairedTenantReferenceAlias.canContinueToStagingReview, true);
assert.match(formatReport(repairedTenantReferenceAlias), /telah direkonsiliasi dengan migration repair/);

const changedRepairedTenantReferenceAlias = compareMigrationVersions([tenantReferenceMigration], [{
  version: '20270214120000',
  name: 'tenant_reference_relationships',
  statements: ['CREATE TABLE public.tenant_reference_items (id text PRIMARY KEY)'],
}]);
assert.equal(changedRepairedTenantReferenceAlias.statementMismatches.length, 1);
assert.equal(changedRepairedTenantReferenceAlias.canContinueToStagingReview, false);
assert.throws(() => compareMigrationVersions([tenantReferenceMigration], [
  { version: '20261101015832', name: 'tenant_reference_relationships', statements: tenantReferenceMigration.statements },
  { version: '20270214120000', name: 'tenant_reference_relationships', statements: tenantReferenceMigration.statements },
]), /duplikat/);

const normal = compareMigrationVersions(local, [{ version: '20270101000000', name: 'profiles' }]);
assert.equal(normal.appliedCount, 1);
assert.equal(normal.pending.length, 1);
assert.equal(normal.pending[0].version, '20270102000000');
assert.equal(normal.canContinueToStagingReview, true);
assert.match(formatReport(normal), /Migration yang belum tercatat \(1\)/);

const unknownRemote = compareMigrationVersions(local, [{ version: '20261231000000', name: 'not_in_repository' }]);
assert.deepEqual(unknownRemote.unknownApplied, ['20261231000000']);
assert.equal(unknownRemote.canContinueToStagingReview, false);
assert.match(formatReport(unknownRemote), /HENTIKAN/);
assert.doesNotMatch(formatReport(unknownRemote), /selaras/);

const outOfOrder = compareMigrationVersions(local, [{ version: '20270102000000', name: 'guardians' }]);
assert.deepEqual(outOfOrder.outOfOrderPending.map(({ version }) => version), ['20270101000000']);
assert.equal(outOfOrder.canContinueToStagingReview, false);

// Regression fixture for the local upgrade-rehearsal boundary through
// 20261206000000, including the migration Supabase recorded as 20261031104213.
// The already-applied staging alias is covered separately below.
const missingStagingMetadataVersions = new Set(['20261205000000', '20261206000000']);
const observedStagingMigrations = sourceMigrationsWithSql
  .filter(({ version }) => version <= '20261206000000')
  .map(({ version, fileName, statements }) => ({
    version,
    name: missingStagingMetadataVersions.has(version)
      ? null
      : fileName.replace(/^\d{14}_/, '').replace(/\.sql$/i, ''),
    // Mirror the observed gap without embedding staging SQL in this fixture.
    statements: missingStagingMetadataVersions.has(version) ? null : statements,
  }));
assert.equal(observedStagingMigrations.length, 49);
const stagingBaselineSource = sourceMigrationsWithSql.filter(({ version }) => version <= '20270302000000');
assert.equal(stagingBaselineSource.length, 135);
const stagingBaseline = compareMigrationVersions(stagingBaselineSource, observedStagingMigrations);
assert.equal(stagingBaseline.appliedCount, 49);
assert.equal(stagingBaseline.latestAppliedVersion, '20261206000000');
assert.equal(stagingBaseline.pending.length, 86);
assert.equal(stagingBaseline.pending[0].version, '20261207000000');
assert.equal(stagingBaseline.pending.at(-1).version, '20270302000000');
assert.equal(stagingBaseline.outOfOrderPending.length, 0);
assert.equal(stagingBaseline.unknownApplied.length, 0);
assert.deepEqual(stagingBaseline.nameMismatches.map(({ version }) => version), [...missingStagingMetadataVersions]);
assert.deepEqual(stagingBaseline.statementMismatches.map(({ version, reason }) => ({ version, reason })), [
  { version: '20261205000000', reason: 'missing' },
  { version: '20261206000000', reason: 'missing' },
]);
assert.equal(stagingBaseline.canContinueToStagingReview, false);
assert.match(formatReport(stagingBaseline), /HENTIKAN/);

// Regression fixture for the read-only PTSAS Production inventory captured on
// 2026-11-06: 47 applied versions through 20261206000000, two missing older
// migrations, and two existing rows with missing name/statement metadata.
const productionMissingMigrationVersions = new Set([
  '20261031104213',
  '20261031225438',
]);
const productionMissingMetadataVersions = new Set([
  '20261205000000',
  '20261206000000',
]);
const productionSourceAtBoundary = sourceMigrationsWithSql
  .filter(({ version }) => version <= '20261206000000');
assert.equal(productionSourceAtBoundary.length, 49);
const observedProductionMigrations = productionSourceAtBoundary
  .filter(({ version }) => !productionMissingMigrationVersions.has(version))
  .map(({ version, fileName, statements }) => ({
    version,
    name: productionMissingMetadataVersions.has(version)
      ? null
      : fileName.replace(/^\d{14}_/, '').replace(/\.sql$/i, ''),
    statements: productionMissingMetadataVersions.has(version) ? null : statements,
  }));
assert.equal(observedProductionMigrations.length, 47);
const productionBaseline = compareMigrationVersions(sourceMigrationsWithSql, observedProductionMigrations);
assert.equal(productionBaseline.appliedCount, 47);
assert.equal(productionBaseline.latestAppliedVersion, '20261206000000');
assert.equal(productionBaseline.pending.length, sourceMigrationsWithSql.length - observedProductionMigrations.length);
assert.deepEqual(
  productionBaseline.outOfOrderPending.map(({ version }) => version),
  [...productionMissingMigrationVersions],
);
assert.equal(productionBaseline.unknownApplied.length, 0);
assert.deepEqual(
  productionBaseline.nameMismatches.map(({ version }) => version),
  [...productionMissingMetadataVersions],
);
assert.deepEqual(
  productionBaseline.statementMismatches.map(({ version, reason }) => ({ version, reason })),
  [...productionMissingMetadataVersions].map((version) => ({ version, reason: 'missing' })),
);
assert.equal(productionBaseline.canContinueToStagingReview, false);
assert.match(formatReport(productionBaseline), /lebih lama dari versi terakhir database/);
assert.match(formatReport(productionBaseline), /20261031104213.*master_data_import_create_only/);
assert.match(formatReport(productionBaseline), /20261031225438.*master_data_audit_feed/);
assert.match(formatReport(productionBaseline), /statement SQL pada ledger kosong/);

const twoMetadataMissingMigrations = sourceMigrationsWithSql.filter(({ version }) =>
  ['20261205000000', '20261206000000'].includes(version)
);
const missingLedgerNames = compareMigrationVersions(twoMetadataMissingMigrations, [
  { version: '20261205000000', name: null },
  { version: '20261206000000', name: null },
]);
assert.deepEqual(missingLedgerNames.nameMismatches.map(({ version }) => version), ['20261205000000', '20261206000000']);
assert.deepEqual(missingLedgerNames.statementMismatches.map(({ version, reason }) => ({ version, reason })), [
  { version: '20261205000000', reason: 'missing' },
  { version: '20261206000000', reason: 'missing' },
]);
assert.equal(missingLedgerNames.canContinueToStagingReview, false);
assert.match(formatReport(missingLedgerNames), /nama migration pada ledger kosong/);
assert.match(formatReport(missingLedgerNames), /statement SQL pada ledger kosong/);

const wrongLedgerName = compareMigrationVersions(local, [{ version: '20270101000000', name: 'different_name' }]);
assert.equal(wrongLedgerName.nameMismatches.length, 1);
assert.equal(wrongLedgerName.canContinueToStagingReview, false);

assert.throws(() => compareMigrationVersions(local, ['invalid-version']), /tidak valid/);
assert.throws(() => compareMigrationVersions(local, ['20270101000000', '20270101000000']), /duplikat/);
assert.deepEqual(parseAppliedMigrationsOutput('[{"version":"20270101000000","name":null}]'), [
  { version: '20270101000000', name: null, statements: null },
]);
assert.throws(() => parseAppliedMigrationsOutput('not-json'), /bukan JSON/);

const localPsqlEnv = psqlEnvironmentFromDatabaseUrl('postgresql://postgres:p%40ss@localhost:54322/postgres');
assert.equal(localPsqlEnv.PGPASSWORD, 'p@ss');
assert.equal(localPsqlEnv.PGSSLMODE, 'disable');
assert.equal(localPsqlEnv.PGPORT, '54322');
assert.equal(localPsqlEnv.PGOPTIONS, '-c default_transaction_read_only=on');

const remotePsqlEnv = psqlEnvironmentFromDatabaseUrl('postgresql://postgres:p%40ss@db.example.invalid:5432/postgres');
assert.equal(remotePsqlEnv.PGSSLMODE, 'require');
assert.throws(
  () => psqlEnvironmentFromDatabaseUrl('postgresql://postgres:p%40ss@db.example.invalid/postgres?sslmode=disable'),
  /SSL mode/
);
assert.throws(() => psqlEnvironmentFromDatabaseUrl('https://db.example.invalid'), /protokol/);
assert.equal(
  psqlEnvironmentFromDatabaseUrl('postgresql://postgres:pw@[::1]:5432/postgres').PGHOST,
  '::1'
);
assert.equal(
  databaseUrlFromSupabaseStatus('API_URL=http://127.0.0.1:54321\nDB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"'),
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
);
assert.equal(
  databaseUrlFromSupabaseStatus('export DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres'),
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
);
assert.throws(() => databaseUrlFromSupabaseStatus('API_URL=http://127.0.0.1:54321'), /DB_URL/);

assert.match(READ_ONLY_LEDGER_QUERY, /BEGIN READ ONLY/);
assert.match(READ_ONLY_LEDGER_QUERY, /SELECT COALESCE/);
assert.match(READ_ONLY_LEDGER_QUERY, /version::text/);
assert.match(READ_ONLY_LEDGER_QUERY, /'name', name/);
assert.match(READ_ONLY_LEDGER_QUERY, /'statements', statements/);
assert.match(READ_ONLY_LEDGER_QUERY, /COMMIT/);
assert.doesNotMatch(READ_ONLY_LEDGER_QUERY, /\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE)\b/i);

const counselingMigration = sourceMigrationsWithSql.find(({ fileName }) =>
  fileName === '20270909000000_boarding_counseling_confidential_sessions.sql');
assert(counselingMigration, 'Confidential counseling requires a new forward-only migration.');
const counselingSql = counselingMigration.statements.join('\n');
assert.match(counselingSql, /boarding_counseling_sessions[\s\S]*note_ciphertext TEXT NOT NULL/);
assert.match(counselingSql, /ENABLE ROW LEVEL SECURITY[\s\S]*FORCE ROW LEVEL SECURITY/);
assert.match(counselingSql, /REVOKE ALL ON TABLE public\.boarding_counseling_sessions, public\.boarding_counseling_events FROM PUBLIC, anon, authenticated/);
assert.match(counselingSql, /REVOKE ALL ON TABLE public\.boarding_counseling_sessions, public\.boarding_counseling_events FROM service_role/);
assert.match(counselingSql, /c\.counselor_user_id = p_actor_user_id[\s\S]*boarding_user_can_access_student/);
assert.match(counselingSql, /session_read/);
assert.doesNotMatch(counselingSql, /GRANT\s+(?:ALL|UPDATE|DELETE)\s+ON\s+TABLE\s+public\.boarding_counseling_sessions/i);
const counselingPgtap = readFileSync(new URL('../supabase/tests/boarding_counseling_privacy.test.sql', import.meta.url), 'utf8');
assert.match(counselingPgtap, /foreign tenant student cannot receive a session/);
assert.match(counselingPgtap, /another Ustadz in the same room cannot read the first counselor/);
assert.match(counselingPgtap, /session_read/);

console.log('Supabase migration preflight logic passed: version/name/SQL lineage comparison, safe SQL parsing, duplicate/unknown versions, TLS enforcement, and read-only SQL.');




