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
assert.match(superAdminModuleGuardSql, /manage_ga_inventory_item\(uuid,uuid,jsonb\)[\s\S]*module_position := strpos\(function_definition, 'module_permissions'\)/);
assert.match(superAdminModuleGuardSql, /and_reverse_position := strpos\([\s\S]*reverse\(' and'\)/);
assert.match(superAdminModuleGuardSql, /guard_start := module_position - and_reverse_position - 2/);
assert.match(superAdminModuleGuardSql, /guard_depth := 0;[\s\S]*guard_end := 0;[\s\S]*WHILE scan_position <= length\(function_definition\) LOOP/);
assert.match(superAdminModuleGuardSql, /guard_fragment := substring\(function_definition FROM guard_start FOR guard_end - guard_start \+ 1\)/);
assert.match(superAdminModuleGuardSql, /function_definition :=[\s\S]*patch\.new_fragment[\s\S]*EXECUTE function_definition/);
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
  'adjust_marketplace_stock_pre_payload_guard(uuid,uuid,uuid,integer,text,uuid)',
  'create_marketplace_order_pre_payload_guard(uuid,uuid,jsonb)',
  'transition_marketplace_order_pre_payload_guard(uuid,uuid,uuid,text,uuid)',
  'create_cbt_exam(uuid,uuid,uuid,jsonb,uuid[],uuid[])',
  'upsert_cbt_question(uuid,uuid,uuid,uuid,jsonb)',
  'save_cbt_tenant_settings(uuid,uuid,timestamptz,jsonb)',
  'import_legacy_cbt_questions(uuid,uuid,text,jsonb)',
  'import_legacy_cbt_settings(uuid,uuid,text,text,jsonb)',
  'grade_lms_submission(uuid,uuid,uuid,uuid,numeric,text)',
  'manage_lms_catalog(uuid,uuid,text,jsonb)',
  'import_legacy_lms_catalog(uuid,uuid,text,jsonb)',
  'save_academic_record(uuid,uuid,text,uuid,uuid,jsonb)',
  'import_legacy_academic_records(uuid,uuid,text,jsonb)',
  'update_ppdb_candidate_guarded(uuid,uuid,uuid,jsonb,jsonb,jsonb)',
  'update_ppdb_candidate_guarded_base(uuid,uuid,uuid,jsonb,jsonb,jsonb)',
  'upsert_alumni_tracer_response(uuid,uuid,text,uuid,uuid,smallint,text,text,text,boolean)',
];
for (const signature of superAdminGuardFunctions) {
  assert(superAdminModuleGuardSql.includes(`'public.${signature}'`), `SuperAdmin guard migration must target ${signature}.`);
}
assert.match(superAdminModuleGuardSql, /role = 'super_admin' OR NOT \(module_permissions \? 'cbt'\)/);
assert.match(superAdminModuleGuardSql, /jsonb_typeof\(module_permissions->'academic'\) = 'boolean'[\s\S]*module_permissions->>'academic' = 'true'/);
assert.match(superAdminModuleGuardSql, /jsonb_typeof\(module_permissions->'ppdb'\) = 'boolean'[\s\S]*module_permissions->>'ppdb' = 'true'/);
assert.match(superAdminModuleGuardSql, /v_role <> 'super_admin' AND v_permissions @> '\{"alumni": false\}'::jsonb/);
assert.match(pegawaiRolePgtap, /Admin explicit Healthcare denial remains enforced[\s\S]*Admin explicit General Affairs denial remains enforced[\s\S]*Admin explicit Marketplace denial remains enforced/);
assert.match(pegawaiRolePgtap, /SuperAdmin passes the Healthcare override gate[\s\S]*SuperAdmin passes the General Affairs override gate[\s\S]*SuperAdmin Marketplace access ignores a tenant module override/);
assert.match(pegawaiRolePgtap, /SuperAdmin bypass does not widen Marketplace access to Pegawai/);
const rolePermissionFallbackMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270405000000_role_permission_fallback.sql');
assert(rolePermissionFallbackMigration, 'SQL module gates must preserve role-baseline access when no per-module override is configured.');
assert.match(rolePermissionFallbackMigration.statements.join('\n'), /v_permissions \? 'boarding'[\s\S]*IS DISTINCT FROM 'true'::jsonb/);
assert.match(rolePermissionFallbackMigration.statements.join('\n'), /actor\.role = 'super_admin'[\s\S]*actor\.module_permissions \? 'users'[\s\S]*ELSE actor\.role = 'admin'/);
assert.match(rolePermissionFallbackMigration.statements.join('\n'), /REVOKE ALL ON FUNCTION public\.link_existing_guardian_account[\s\S]*FROM PUBLIC, anon, authenticated/i);
assert.match(rolePermissionFallbackMigration.statements.join('\n'), /GRANT EXECUTE ON FUNCTION public\.link_existing_guardian_account[\s\S]*TO service_role/i);
const alumniEventsMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270406000000_alumni_community_events.sql');
assert(alumniEventsMigration, 'Alumni community events need a forward-only tenant-scoped migration.');
assert.match(alumniEventsMigration.statements.join('\n'), /CREATE TABLE public\.alumni_community_events[\s\S]*tenant_id UUID NOT NULL[\s\S]*client_request_id UUID NOT NULL/i);
assert.match(alumniEventsMigration.statements.join('\n'), /FORCE ROW LEVEL SECURITY[\s\S]*REVOKE ALL ON TABLE public\.alumni_community_events FROM PUBLIC, anon, authenticated/i);
assert.match(alumniEventsMigration.statements.join('\n'), /GRANT EXECUTE ON FUNCTION public\.create_alumni_community_event[\s\S]*TO service_role/i);
assert.match(alumniEventsMigration.statements.join('\n'), /p_actor_user_id[\s\S]*p_expected_role[\s\S]*p_tenant_id/);
assert.match(alumniEventsMigration.statements.join('\n'), /pg_advisory_xact_lock[\s\S]*alumni-event:/);
const alumniTracerMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270408000000_alumni_tracer_study.sql');
assert(alumniTracerMigration, 'Alumni Tracer Study requires a forward-only tenant-scoped migration.');
assert.match(alumniTracerMigration.statements.join('\n'), /CREATE TABLE public\.alumni_tracer_responses[\s\S]*tenant_id UUID NOT NULL[\s\S]*consent_confirmed_at TIMESTAMPTZ NOT NULL/i);
assert.match(alumniTracerMigration.statements.join('\n'), /UNIQUE \(tenant_id, alumni_profile_id, survey_year\)/i);
assert.match(alumniTracerMigration.statements.join('\n'), /FORCE ROW LEVEL SECURITY[\s\S]*REVOKE ALL ON TABLE public\.alumni_tracer_responses, public\.alumni_tracer_mutation_requests FROM PUBLIC, anon, authenticated, service_role/i);
assert.match(alumniTracerMigration.statements.join('\n'), /p_consent_confirmed IS DISTINCT FROM TRUE[\s\S]*p_activity_status NOT IN/i);
assert.match(alumniTracerMigration.statements.join('\n'), /v_permissions @> '\{"alumni": false\}'::jsonb/);
assert.match(alumniTracerMigration.statements.join('\n'), /payload_fingerprint TEXT NOT NULL CHECK/);
assert.match(alumniTracerMigration.statements.join('\n'), /v_payload_fingerprint := encode\(extensions\.digest/);
assert.match(alumniTracerMigration.statements.join('\n'), /pg_advisory_xact_lock[\s\S]*alumni-tracer-request:[\s\S]*alumni-tracer-response:/);
assert.match(alumniTracerMigration.statements.join('\n'), /GRANT EXECUTE ON FUNCTION public\.upsert_alumni_tracer_response[\s\S]*TO service_role/i);
const quranCatalogMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270320000000_tahfidz_quran_surah_catalog.sql');
assert(quranCatalogMigration, 'Canonical Quran reference data and Tahfidz validation need a forward-only migration.');
assert.match(quranCatalogMigration.statements.join('\n'), /CREATE TABLE IF NOT EXISTS public\.quran_surahs/i);
assert.match(quranCatalogMigration.statements.join('\n'), /surah_number SMALLINT/);
assert.match(quranCatalogMigration.statements.join('\n'), /REVOKE ALL ON TABLE public\.quran_surahs FROM PUBLIC, anon, authenticated/i);
assert.match(quranCatalogMigration.statements.join('\n'), /GRANT SELECT ON TABLE public\.quran_surahs TO service_role/i);
assert.match(quranCatalogMigration.statements.join('\n'), /DROP TRIGGER IF EXISTS tahfidz_records_validate_quran_reference_insert/i);
const quranLegacySql = readFileSync(new URL('../supabase/fixtures/applied-migrations/20261109145507_tahfidz_quran_surah_catalog.sql', import.meta.url), 'utf8');
const quranLegacyAlias = compareMigrationVersions([quranCatalogMigration], [{
  version: '20261109145507',
  name: 'tahfidz_quran_surah_catalog',
  statements: canonicalizeMigrationStatements(quranLegacySql),
}]);
assert.deepEqual(quranLegacyAlias.unknownApplied, []);
assert.equal(quranLegacyAlias.statementMismatches.length, 0, 'VQE Quran alias must match the pinned historical SQL fingerprint.');
assert.deepEqual(quranLegacyAlias.migrationAliasesPendingRepair, [{
  from: '20261109145507', to: '20270320000000', name: 'tahfidz_quran_surah_catalog',
}]);
assert.equal(quranLegacyAlias.canContinueToStagingReview, false, 'The alias remains blocked until ledger repair is explicitly reviewed.');
const alteredQuranAlias = compareMigrationVersions([quranCatalogMigration], [{
  version: '20261109145507',
  name: 'tahfidz_quran_surah_catalog',
  statements: ['CREATE TABLE public.quran_surahs (surah_number text)'],
}]);
assert.equal(alteredQuranAlias.statementMismatches.length, 1, 'Unrecognized SQL must not pass as a verified Quran alias.');
for (const aliasCase of [
  {
    from: '20261109145522',
    to: '20270327000000',
    name: 'tahfidz_persisted_leaderboard',
    fileName: '20270327000000_tahfidz_persisted_leaderboard.sql',
  },
  {
    from: '20261211024459',
    to: '20270413000000',
    name: 'hris_employee_account_scope',
    fileName: '20270413000000_hris_employee_account_scope.sql',
  },
  {
    from: '20261109145534',
    to: '20270328000000',
    name: 'tahfidz_bulk_daily_target_write_api',
    fileName: '20270328000000_tahfidz_bulk_daily_target_write_api.sql',
    appliedSqlFixture: '../supabase/fixtures/applied-migrations/20261109145534_tahfidz_bulk_daily_target_write_api.sql',
  },
  {
    from: '20270312000000',
    to: '20270329000000',
    name: 'tahfidz_target_decimal_precision',
    fileName: '20270329000000_tahfidz_target_decimal_precision.sql',
    collidingSourceVersion: true,
  },
  {
    from: '20270314000000',
    to: '20270321000000',
    name: 'cbt_tenant_settings_write_api',
    fileName: '20270321000000_cbt_tenant_settings_write_api.sql',
    collidingSourceVersion: true,
  },
  {
    from: '20270315000000',
    to: '20270322000000',
    name: 'cbt_admin_dashboard_summary',
    fileName: '20270322000000_cbt_admin_dashboard_summary.sql',
    collidingSourceVersion: true,
  },
  {
    from: '20270316000000',
    to: '20270323000000',
    name: 'cbt_admin_question_keyset_pages',
    fileName: '20270323000000_cbt_admin_question_keyset_pages.sql',
    collidingSourceVersion: true,
  },
  {
    from: '20270317000000',
    to: '20270324000000',
    name: 'cbt_admin_student_roster_pages',
    fileName: '20270324000000_cbt_admin_student_roster_pages.sql',
  },
  {
    from: '20270318000000',
    to: '20270325000000',
    name: 'cbt_admin_assignment_pages',
    fileName: '20270325000000_cbt_admin_assignment_pages.sql',
  },
  {
    from: '20270319000000',
    to: '20270326000000',
    name: 'cbt_admin_exam_pages',
    fileName: '20270326000000_cbt_admin_exam_pages.sql',
  },
]) {
  const canonical = sourceMigrationsWithSql.find(({ fileName }) => fileName === aliasCase.fileName);
  assert(canonical, `Canonical migration is missing: ${aliasCase.fileName}`);
  const appliedSql = aliasCase.appliedSqlFixture
    ? readFileSync(new URL(aliasCase.appliedSqlFixture, import.meta.url), 'utf8')
    : canonical.statements.join(';\n');
  const aliasReport = compareMigrationVersions(sourceMigrationsWithSql, [{
    version: aliasCase.from,
    name: aliasCase.name,
    statements: canonicalizeMigrationStatements(appliedSql),
  }]);
  assert.deepEqual(aliasReport.unknownApplied, []);
  assert.deepEqual(aliasReport.nameMismatches, [], `${aliasCase.name} alias name must match the source target.`);
  assert.deepEqual(aliasReport.statementMismatches, [], `${aliasCase.name} VQE SQL must match the pinned source or legacy fingerprint.`);
  assert.deepEqual(aliasReport.migrationAliasesPendingRepair, [{
    from: aliasCase.from, to: aliasCase.to, name: aliasCase.name,
  }]);
  assert.deepEqual(aliasReport.validatedMigrationAliases, [{
    from: aliasCase.from, to: aliasCase.to, name: aliasCase.name,
  }]);
  assert.equal(aliasReport.pending.some(({ version }) => version === aliasCase.to), false,
    `${aliasCase.name} target must be recognized as already applied under its verified alias.`);
  if (aliasCase.collidingSourceVersion) {
    assert.equal(aliasReport.pending.some(({ version }) => version === aliasCase.from), true,
      `${aliasCase.name} must leave the different source migration at the colliding version pending.`);
    assert.equal(aliasReport.outOfOrderPending.some(({ version }) => version === aliasCase.from), true,
      `${aliasCase.name} colliding source migration must remain an out-of-order gate.`);
  }
  assert.equal(aliasReport.canContinueToStagingReview, false,
    `${aliasCase.name} remains blocked pending ledger reconciliation and ordered migration review.`);
}
const canonicalProductionCollisionVersions = [
  '20270312000000',
  '20270314000000',
  '20270315000000',
  '20270316000000',
  '20270321000000',
  '20270322000000',
  '20270323000000',
  '20270324000000',
  '20270325000000',
  '20270326000000',
  '20270328000000',
  '20270329000000',
];
const canonicalProductionCollisionLedger = canonicalProductionCollisionVersions.map((version) => {
  const migration = sourceMigrationsWithSql.find((candidate) => candidate.version === version);
  assert(migration, `Canonical production migration is missing: ${version}`);
  return {
    version,
    name: migration.fileName.replace(/^\d{14}_/, '').replace(/\.sql$/i, ''),
    statements: migration.statements,
  };
});
const canonicalProductionCollisionReport = compareMigrationVersions(
  sourceMigrationsWithSql,
  canonicalProductionCollisionLedger,
);
assert.deepEqual(canonicalProductionCollisionReport.migrationAliasesPendingRepair, [],
  'Canonical production migrations at source and colliding timestamps must not be treated as VQE aliases.');
assert.deepEqual(canonicalProductionCollisionReport.validatedMigrationAliases, [],
  'Canonical production migrations must not be reported as validated VQE aliases.');
assert.deepEqual(canonicalProductionCollisionReport.repairedMigrationAliases, [],
  'Canonical production migrations must not be reported as repaired VQE aliases.');
assert.deepEqual(canonicalProductionCollisionReport.nameMismatches, []);
assert.deepEqual(canonicalProductionCollisionReport.statementMismatches, []);
assert(canonicalProductionCollisionVersions.every((version) =>
  !canonicalProductionCollisionReport.pending.some((migration) => migration.version === version)),
'Canonical production migrations must remain recognized as applied at their original versions.');
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270306000000_library_book_category_reference_writes.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270401000000_tahfidz_monthly_leaderboard.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270328000000_tahfidz_bulk_daily_target_write_api.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270329000000_tahfidz_target_decimal_precision.sql'));
const bulkPrecisionGuardMigration = sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270402000000_tahfidz_bulk_target_precision_guard.sql');
assert(bulkPrecisionGuardMigration, 'VQE batch RPC precision drift needs a forward-only correction.');
assert.match(bulkPrecisionGuardMigration.statements.join('\n'), /p_ziyadah_pages_per_day <> trunc\(p_ziyadah_pages_per_day, 2\)/);
assert.match(bulkPrecisionGuardMigration.statements.join('\n'), /p_murojaah_pages_per_day <> trunc\(p_murojaah_pages_per_day, 2\)/);
assert.match(bulkPrecisionGuardMigration.statements.join('\n'), /REVOKE ALL ON FUNCTION public\.record_tahfidz_daily_targets_bulk[\s\S]*?FROM PUBLIC, anon, authenticated/i);
assert.match(bulkPrecisionGuardMigration.statements.join('\n'), /GRANT EXECUTE ON FUNCTION public\.record_tahfidz_daily_targets_bulk[\s\S]*?TO service_role/i);
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270203000000_boarding_unit_scope.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270204000000_tahfidz_achievement_summary.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270205000000_guardian_self_registration.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270207000000_public_schema_migration_ownership.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270209000000_harden_ppdb_trigger_search_path.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270210000000_internalize_tenant_rls_helpers.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270211000000_optimize_profile_rls_initplans.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270212000000_optimize_core_tenant_query_indexes.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20261031225438_master_data_audit_feed.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270214120000_tenant_reference_relationships.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270215000000_harden_reference_relationship_contract.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270216000000_tenant_operational_choice_relationships.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270217000000_index_tenant_choice_foreign_keys.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270218000000_operational_relationships_and_naming_series.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270225000000_restore_idempotency_for_generated_identifiers.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270219000000_naming_series_master_data_ids.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270220000000_student_nis_source_idempotency.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270221000000_enforce_auto_business_identifiers.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270222000000_extend_naming_series_business_identifiers.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270223000000_additional_operational_naming_series.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270224000000_ga_business_identifier_update_guard.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270228000000_academic_record_cursor_indexes.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270301000000_academic_student_roster_pagination.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270302000000_academic_class_reference_pagination.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270303000000_master_data_student_import_relationships.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270304000000_student_room_assignment_reference_locks.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270305000000_academic_schedule_idempotency_retry.sql'));
assert(sourceMigrationsWithSql.some(({ fileName }) => fileName === '20270306000000_library_book_category_reference_writes.sql'));
const tenantSettingsConflictMigration = sourceMigrationsWithSql.find(
  ({ fileName }) => fileName === '20270307000000_tenant_settings_conflict_http_409.sql'
);
assert(tenantSettingsConflictMigration, 'Tenant settings conflicts need a forward-only HTTP 409 migration.');
assert.match(tenantSettingsConflictMigration.statements.join('\n'), /RAISE SQLSTATE 'PT409'/i);
assert.doesNotMatch(tenantSettingsConflictMigration.statements.join('\n'), /ERRCODE\s*=\s*'40001'/i);
const roomAssignmentLockMigration = sourceMigrationsWithSql.find(
  ({ fileName }) => fileName === '20270304000000_student_room_assignment_reference_locks.sql'
);
assert.match(roomAssignmentLockMigration.statements.join('\n'), /WHERE id = p_tenant_id AND status = 'active'\s+FOR SHARE/i);
assert.match(roomAssignmentLockMigration.statements.join('\n'), /SELECT \* INTO v_building[\s\S]*?WHERE tenant_id = p_tenant_id AND category = 'Gedung' AND id = v_building_id[\s\S]*?FOR SHARE/i);
assert.doesNotMatch(roomAssignmentLockMigration.statements.join('\n'), /FOR KEY SHARE/i);
const ppdbRoomLockFunction = roomAssignmentLockMigration.statements
  .filter((statement) => statement.includes('CREATE OR REPLACE FUNCTION public.onboard_accepted_ppdb_candidate('))
  .join('\n');
assert.match(ppdbRoomLockFunction, /WHERE id = p_tenant_id AND status = 'active'[\s\S]*?FOR SHARE/i);
assert.equal([...ppdbRoomLockFunction.matchAll(/\bFOR SHARE\b/gi)].length, 4);
assert.match(
  sourceMigrationsWithSql.find(({ fileName }) => fileName === '20270302000000_academic_class_reference_pagination.sql').statements.join('\n'),
  /lower\(name\) text_pattern_ops/i
);
assert(sourceMigrationsWithSql.every(({ statements }) => Array.isArray(statements) && statements.length > 0));

const migrationIndex = (fileName) => sourceMigrationsWithSql.findIndex((migration) => migration.fileName === fileName);
const tenantReferencesIndex = migrationIndex('20270214120000_tenant_reference_relationships.sql');
const requiredPredecessors = [
  '20270126000000_tenant_enterprise_units.sql',
  '20270128000000_finance_expense_unit_scope.sql',
  '20270129000000_finance_budget_unit_scope.sql',
  '20270130000000_master_data_unit_assignment.sql',
  '20270201000000_academic_unit_scope.sql',
];
for (const fileName of requiredPredecessors) {
  const index = migrationIndex(fileName);
  assert(index >= 0, `Migration prasyarat tidak ditemukan: ${fileName}`);
  assert(tenantReferencesIndex > index, `${fileName} harus dijalankan sebelum migrasi katalog tenant`);
}
const referenceContractIndex = migrationIndex('20270215000000_harden_reference_relationship_contract.sql');
assert(referenceContractIndex >= 0);
assert(tenantReferencesIndex < referenceContractIndex);

const sqlLocal = listLocalMigrations(
  ['20270101000000_profiles.sql'],
  () => '-- local comment\nCREATE TABLE profiles (id uuid PRIMARY KEY);'
);
const sqlApplied = parseAppliedMigrationsOutput(JSON.stringify([{
  version: '20270101000000',
  name: 'profiles',
  statements: ['-- comment from the database\nCREATE TABLE profiles (id uuid PRIMARY KEY)'],
}]));
const matchingSql = compareMigrationVersions(sqlLocal, sqlApplied);
assert.equal(matchingSql.statementMismatches.length, 0);
assert.equal(matchingSql.canContinueToStagingReview, true);

// Supabase can store a migration file as one ledger element; split it safely
// before comparing it with the local statement list, including dollar-quoted bodies.
const bundledSql = [
  '-- a complete migration may arrive as one stored string',
  'CREATE TABLE profiles (id uuid PRIMARY KEY);',
  'CREATE FUNCTION profile_probe() RETURNS void LANGUAGE plpgsql AS $body$',
  'BEGIN PERFORM 1; RETURN; END;',
  '$body$;',
  'GRANT SELECT ON profiles TO authenticated;',
].join('\n');
const bundledLocal = listLocalMigrations(
  ['20270103000000_bundled.sql'],
  () => bundledSql
);
const bundledApplied = parseAppliedMigrationsOutput(JSON.stringify([{
  version: '20270103000000',
  name: 'bundled',
  statements: [bundledSql],
}]));
const bundledReport = compareMigrationVersions(bundledLocal, bundledApplied);
assert.equal(bundledLocal[0].statements.length, 3);
assert.equal(bundledApplied[0].statements.length, 3);
assert.equal(bundledReport.statementMismatches.length, 0);
assert.equal(bundledReport.canContinueToStagingReview, true);

const emptyAppliedStatement = compareMigrationVersions(sqlLocal, [{
  version: '20270101000000',
  name: 'profiles',
  statements: [';'],
}]);
assert.equal(emptyAppliedStatement.statementMismatches[0].reason, 'missing');

const changedSql = compareMigrationVersions(sqlLocal, [{
  version: '20270101000000',
  name: 'profiles',
  statements: ['CREATE TABLE profiles (id text PRIMARY KEY)'],
}]);
assert.equal(changedSql.statementMismatches.length, 1);
assert.equal(changedSql.canContinueToStagingReview, false);
assert.match(formatReport(changedSql), /statement SQL pada ledger/);

const absentSql = compareMigrationVersions(sqlLocal, [{ version: '20270101000000', name: 'profiles', statements: null }]);
assert.equal(absentSql.statementMismatches[0].reason, 'missing');
assert.equal(absentSql.canContinueToStagingReview, false);

const tenantReferenceMigration = sourceMigrationsWithSql.find(({ fileName }) =>
  fileName === '20270214120000_tenant_reference_relationships.sql'
);
const oldTenantReferenceAlias = compareMigrationVersions([tenantReferenceMigration], [{
  version: '20261101015832',
  name: 'tenant_reference_relationships',
  statements: tenantReferenceMigration.statements,
}]);
assert.deepEqual(oldTenantReferenceAlias.unknownApplied, []);
assert.equal(oldTenantReferenceAlias.pending.length, 0);
assert.equal(oldTenantReferenceAlias.statementMismatches.length, 0);
assert.deepEqual(oldTenantReferenceAlias.migrationAliasesPendingRepair, [{
  from: '20261101015832', to: '20270214120000', name: 'tenant_reference_relationships',
}]);
assert.deepEqual(oldTenantReferenceAlias.validatedMigrationAliases, [{
  from: '20261101015832', to: '20270214120000', name: 'tenant_reference_relationships',
}]);
assert.equal(oldTenantReferenceAlias.canContinueToStagingReview, false);
assert.match(formatReport(oldTenantReferenceAlias), /riwayat migrasi staging masih memakai versi lama/);
assert.match(formatReport(oldTenantReferenceAlias), /SQL cocok persis/);

const academicClassReferenceMigration = sourceMigrationsWithSql.find(({ fileName }) =>
  fileName === '20270302000000_academic_class_reference_pagination.sql'
);
const oldAcademicClassReferenceAlias = compareMigrationVersions([academicClassReferenceMigration], [{
  version: '20261105070231',
  name: 'academic_class_reference_pagination',
  statements: academicClassReferenceMigration.statements,
}]);
assert.deepEqual(oldAcademicClassReferenceAlias.unknownApplied, []);
assert.equal(oldAcademicClassReferenceAlias.pending.length, 0);
assert.equal(oldAcademicClassReferenceAlias.statementMismatches.length, 0);
assert.deepEqual(oldAcademicClassReferenceAlias.migrationAliasesPendingRepair, [{
  from: '20261105070231', to: '20270302000000', name: 'academic_class_reference_pagination',
}]);
assert.deepEqual(oldAcademicClassReferenceAlias.validatedMigrationAliases, [{
  from: '20261105070231', to: '20270302000000', name: 'academic_class_reference_pagination',
}]);
assert.equal(oldAcademicClassReferenceAlias.canContinueToStagingReview, false);
assert.match(formatReport(oldAcademicClassReferenceAlias), /SQL cocok persis/);

const roomAssignmentReferenceMigration = sourceMigrationsWithSql.find(({ fileName }) =>
  fileName === '20270304000000_student_room_assignment_reference_locks.sql'
);
const oldRoomAssignmentReferenceAlias = compareMigrationVersions([roomAssignmentReferenceMigration], [{
  version: '20261106151606',
  name: 'student_room_assignment_reference_locks',
  statements: roomAssignmentReferenceMigration.statements,
}]);
assert.deepEqual(oldRoomAssignmentReferenceAlias.unknownApplied, []);
assert.equal(oldRoomAssignmentReferenceAlias.pending.length, 0);
assert.equal(oldRoomAssignmentReferenceAlias.statementMismatches.length, 0);
assert.deepEqual(oldRoomAssignmentReferenceAlias.migrationAliasesPendingRepair, [{
  from: '20261106151606', to: '20270304000000', name: 'student_room_assignment_reference_locks',
}]);
assert.deepEqual(oldRoomAssignmentReferenceAlias.validatedMigrationAliases, [{
  from: '20261106151606', to: '20270304000000', name: 'student_room_assignment_reference_locks',
}]);
assert.equal(oldRoomAssignmentReferenceAlias.canContinueToStagingReview, false);
assert.match(formatReport(oldRoomAssignmentReferenceAlias), /SQL cocok persis/);

const changedAcademicClassReferenceAlias = compareMigrationVersions([academicClassReferenceMigration], [{
  version: '20261105070231',
  name: 'academic_class_reference_pagination',
  statements: ['CREATE TABLE public.academic_class_alias_mismatch (id UUID PRIMARY KEY)'],
}]);
assert.equal(changedAcademicClassReferenceAlias.statementMismatches.length, 1);
assert.equal(changedAcademicClassReferenceAlias.canContinueToStagingReview, false);

const hrisEmployeeAccountScopeMigration = sourceMigrationsWithSql.find(({ version }) => version === '20270413000000');
assert(hrisEmployeeAccountScopeMigration, 'HRIS employee account scope migration must be present in source.');
const changedHrisEmployeeAccountScopeAlias = compareMigrationVersions([hrisEmployeeAccountScopeMigration], [{
  version: '20261211024459',
  name: 'hris_employee_account_scope',
  statements: ['CREATE TABLE public.hris_account_scope_mismatch (id UUID PRIMARY KEY)'],
}]);
assert.equal(changedHrisEmployeeAccountScopeAlias.statementMismatches.length, 1,
  'An HRIS alias with different SQL must remain blocked.');
assert.equal(changedHrisEmployeeAccountScopeAlias.canContinueToStagingReview, false);

const repairedAcademicClassReferenceAlias = compareMigrationVersions([academicClassReferenceMigration], [{
  version: '20270302000000',
  name: null,
  statements: null,
}]);
assert.equal(repairedAcademicClassReferenceAlias.statementMismatches.length, 0);
assert.deepEqual(repairedAcademicClassReferenceAlias.repairedMigrationAliases, [{
  version: '20270302000000', name: 'academic_class_reference_pagination',
}]);
assert.equal(repairedAcademicClassReferenceAlias.canContinueToStagingReview, true);

const changedTenantReferenceAlias = compareMigrationVersions([tenantReferenceMigration], [{
  version: '20261101015832',
  name: 'tenant_reference_relationships',
  statements: ['CREATE TABLE public.tenant_reference_items (id text PRIMARY KEY)'],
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

const counselingOutputsMigration = sourceMigrationsWithSql.find(({ fileName }) =>
  fileName === '20270912000000_boarding_counseling_case_outputs.sql');
assert(counselingOutputsMigration, 'Counseling outputs require a separate forward-only migration.');
const counselingOutputsSql = counselingOutputsMigration.statements.join('\n');
assert.match(counselingOutputsSql, /print_enabled BOOLEAN NOT NULL DEFAULT FALSE[\s\S]*export_enabled BOOLEAN NOT NULL DEFAULT FALSE/,
  'existing and new counseling cases keep print/export disabled by default');
assert.match(counselingOutputsSql, /event_metadata JSONB NOT NULL DEFAULT '\{\}'::JSONB[\s\S]*jsonb_typeof\(event_metadata\) = 'object'/,
  'output audit metadata is constrained to a JSON object');
assert.match(counselingOutputsSql, /CREATE FUNCTION public\.set_boarding_counseling_case_output_policy[\s\S]*SECURITY INVOKER/,
  'case output choices are checked by a caller-context RPC');
assert.match(counselingOutputsSql, /CREATE FUNCTION public\.audit_boarding_counseling_output_request[\s\S]*boarding\.action\.print-counseling[\s\S]*boarding\.action\.export-counseling/,
  'print and export use distinct granular permissions');
assert.match(counselingOutputsSql, /assignment\.counselor_user_id = p_actor_user_id\s+AND assignment\.status = 'active'/,
  'Ustadz output actions require a current explicit per-case assignment');
assert.match(counselingOutputsSql, /FOR UPDATE OF session/,
  'an output request serializes with a per-case output-policy change');
assert.match(counselingOutputsSql, /REVOKE ALL ON FUNCTION public\.audit_boarding_counseling_output_request[\s\S]*FROM PUBLIC, anon, authenticated/,
  'browser roles cannot call the output audit RPC');
assert.doesNotMatch(counselingOutputsSql, /SECURITY DEFINER|CREATE POLICY|GRANT [^;]+ TO authenticated/i,
  'the output migration does not create a security-definer bypass or direct browser policy');
assert.match(counselingPgtap, /case print and export choices default to disabled/);
assert.match(counselingPgtap, /selected counselor cannot change output choices without a separate detailed permission/);
assert.match(counselingPgtap, /a case output request cannot cross the tenant boundary/);
assert.match(counselingPgtap, /output audit metadata contains neither note ciphertext nor note fingerprint values/);

console.log('Supabase migration preflight logic passed: version/name/SQL lineage comparison, safe SQL parsing, duplicate/unknown versions, TLS enforcement, and read-only SQL.');




