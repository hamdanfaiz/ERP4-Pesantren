import { compareCatalogSummary, compareCatalogDetails } from './lib/compare-catalog-summary.mjs';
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
function sourceFunction(file, declaration, replacement) {
  const sql = readFileSync(join('supabase/migrations', file), 'utf8');
  const start = sql.indexOf(declaration);
  const end = sql.indexOf('$$;', start);
  if (start < 0 || end < 0) throw new Error('Cannot locate source function for local bridge experiment.');
  return sql.slice(start, end + 3).replace(declaration, replacement);
}
function testGaBridge() {
  const check = psql(['-At', '-c', `
    SELECT CASE WHEN
      to_regprocedure('public.manage_ga_inventory_item_with_legacy_code(uuid,uuid,jsonb)') IS NOT NULL
      AND strpos(pg_get_functiondef(to_regprocedure('public.manage_ga_inventory_item(uuid,uuid,jsonb)')), 'v_existing_event') > 0
      AND strpos(pg_get_functiondef(to_regprocedure('public.manage_ga_inventory_item(uuid,uuid,jsonb)')), 'allocate_tenant_extended_naming_series') = 0
    THEN 'expected-drift' ELSE 'unexpected' END
  `]);
  if (check.status !== 0 || check.stdout.trim() !== 'expected-drift') return false;
  const legacy = sourceFunction('20261222000000_ga_inventory_event_payload_guard.sql',
    'CREATE OR REPLACE FUNCTION public.manage_ga_inventory_item(',
    'CREATE OR REPLACE FUNCTION public.manage_ga_inventory_item_with_legacy_code(');
  const wrapper = sourceFunction('20270222000000_extend_naming_series_business_identifiers.sql',
    'CREATE FUNCTION public.manage_ga_inventory_item(', 'CREATE OR REPLACE FUNCTION public.manage_ga_inventory_item(');
  const repair = psql(['-c', 'BEGIN;\n' + legacy + '\n' + wrapper + '\nCOMMIT;']);
  return repair.status === 0;
}
function testMarketplaceBridge() {
  const check = psql(['-At', '-c', `
    SELECT CASE WHEN
      to_regprocedure('public.manage_marketplace_product_with_legacy_sku(uuid,uuid,jsonb)') IS NOT NULL
      AND strpos(pg_get_functiondef(to_regprocedure('public.manage_marketplace_product_pre_payload_guard(uuid,uuid,jsonb)')), 'allocate_tenant_extended_naming_series') > 0
      AND strpos(pg_get_functiondef(to_regprocedure('public.manage_marketplace_product(uuid,uuid,jsonb)')), 'marketplace_mutation_requests') > 0
    THEN 'expected-drift' ELSE 'unexpected' END
  `]);
  if (check.status !== 0 || check.stdout.trim() !== 'expected-drift') return false;
  const original = sourceFunction('20261125000000_marketplace_runtime.sql',
    'CREATE OR REPLACE FUNCTION public.manage_marketplace_product(',
    'CREATE OR REPLACE FUNCTION public.manage_marketplace_product_pre_payload_guard(');
  const guarded = sourceFunction('20261213000000_marketplace_mutation_payload_guard.sql',
    'CREATE FUNCTION public.manage_marketplace_product(',
    'CREATE OR REPLACE FUNCTION public.manage_marketplace_product_with_legacy_sku(');
  const wrapper = sourceFunction('20270223000000_additional_operational_naming_series.sql',
    'CREATE FUNCTION public.manage_marketplace_product(', 'CREATE OR REPLACE FUNCTION public.manage_marketplace_product(');
  const acl = `
    REVOKE ALL ON FUNCTION public.manage_marketplace_product_pre_payload_guard(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
    REVOKE ALL ON FUNCTION public.manage_marketplace_product_with_legacy_sku(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
    REVOKE ALL ON FUNCTION public.manage_marketplace_product(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
    GRANT EXECUTE ON FUNCTION public.manage_marketplace_product(uuid,uuid,jsonb) TO service_role;
  `;
  const repair = psql(['-c', 'BEGIN;\n' + original + '\n' + guarded + '\n' + wrapper + '\n' + acl + '\nCOMMIT;']);
  return repair.status === 0;
}
function testRemainingFunctionChains() {
  const check = psql(['-At', '-c', `
    SELECT count(*) FROM unnest(ARRAY[
      'public.manage_cooperative_supplier(uuid,uuid,jsonb)',
      'public.manage_cooperative_supplier_pre_payload_guard(uuid,uuid,jsonb)',
      'public.manage_waqf_asset(uuid,uuid,jsonb)',
      'public.manage_waqf_asset_pre_payload_guard(uuid,uuid,jsonb)',
      'public.manage_waqf_asset_with_legacy_code(uuid,uuid,jsonb)',
      'public.record_donation(uuid,uuid,jsonb)',
      'public.record_donation_pre_payload_guard(uuid,uuid,jsonb)',
      'public.record_donation_with_naming_series(uuid,uuid,jsonb)',
      'public.create_tenant_laundry_order_pre_payload_guard(uuid,uuid,uuid,numeric,integer,uuid)',
      'public.create_tenant_laundry_order_with_naming_series(uuid,uuid,uuid,numeric,integer,uuid)'
    ]) AS signature WHERE to_regprocedure(signature) IS NOT NULL
  `]);
  if (check.status !== 0 || check.stdout.trim() !== '10') return false;
  const definitions = [
    sourceFunction('20261204000000_laundry_runtime.sql',
      'CREATE OR REPLACE FUNCTION public.create_tenant_laundry_order(',
      'CREATE OR REPLACE FUNCTION public.create_tenant_laundry_order_pre_payload_guard('),
    sourceFunction('20270223000000_additional_operational_naming_series.sql',
      'CREATE OR REPLACE FUNCTION public.create_tenant_laundry_order(',
      'CREATE OR REPLACE FUNCTION public.create_tenant_laundry_order_with_naming_series('),
    sourceFunction('20261210000000_cooperative_supplier_import_status.sql',
      'CREATE OR REPLACE FUNCTION public.manage_cooperative_supplier(',
      'CREATE OR REPLACE FUNCTION public.manage_cooperative_supplier_pre_payload_guard('),
    sourceFunction('20261231000000_cooperative_supplier_payload_idempotency.sql',
      'CREATE FUNCTION public.manage_cooperative_supplier(', 'CREATE OR REPLACE FUNCTION public.manage_cooperative_supplier('),
    sourceFunction('20261126000000_donation_waqf_runtime.sql',
      'CREATE OR REPLACE FUNCTION public.manage_waqf_asset(',
      'CREATE OR REPLACE FUNCTION public.manage_waqf_asset_pre_payload_guard('),
    sourceFunction('20261214000000_donation_mutation_payload_guard.sql',
      'CREATE FUNCTION public.manage_waqf_asset(', 'CREATE OR REPLACE FUNCTION public.manage_waqf_asset_with_legacy_code('),
    sourceFunction('20270223000000_additional_operational_naming_series.sql',
      'CREATE FUNCTION public.manage_waqf_asset(', 'CREATE OR REPLACE FUNCTION public.manage_waqf_asset('),
    sourceFunction('20261126000000_donation_waqf_runtime.sql',
      'CREATE OR REPLACE FUNCTION public.record_donation(',
      'CREATE OR REPLACE FUNCTION public.record_donation_pre_payload_guard('),
    sourceFunction('20270223000000_additional_operational_naming_series.sql',
      'CREATE OR REPLACE FUNCTION public.record_donation(',
      'CREATE OR REPLACE FUNCTION public.record_donation_with_naming_series('),
    sourceFunction('20270225000000_restore_idempotency_for_generated_identifiers.sql',
      'CREATE FUNCTION public.record_donation(', 'CREATE OR REPLACE FUNCTION public.record_donation('),
  ];
  const privateFunctions = ['manage_cooperative_supplier_pre_payload_guard', 'manage_waqf_asset_pre_payload_guard',
    'manage_waqf_asset_with_legacy_code', 'record_donation_pre_payload_guard', 'record_donation_with_naming_series'];
  const publicFunctions = ['manage_cooperative_supplier', 'manage_waqf_asset', 'record_donation'];
  const acl = [
    'REVOKE ALL ON FUNCTION public.create_tenant_laundry_order_pre_payload_guard(uuid,uuid,uuid,numeric,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;',
    'REVOKE ALL ON FUNCTION public.create_tenant_laundry_order_with_naming_series(uuid,uuid,uuid,numeric,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;',
    ...privateFunctions.map((name) => 'REVOKE ALL ON FUNCTION public.' + name + '(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;'),
    ...publicFunctions.map((name) => 'REVOKE ALL ON FUNCTION public.' + name + '(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.' + name + '(uuid,uuid,jsonb) TO service_role;'),
  ];
  const repair = psql(['-c', 'BEGIN;\n' + [...definitions, ...acl].join('\n') + '\nCOMMIT;']);
  return repair.status === 0;
}
// Compare catalog metadata only with the recorded Production snapshot. This local
// comparison is advisory and does not establish a restorable Production backup.
function compareProductionCatalog() {
  const catalogSql = readFileSync('docs/active/06_DATABASE/SCHEMA_REHEARSAL_CATALOG_READ_ONLY.sql', 'utf8');
  const marker = '\nselect jsonb_object_agg(kind, fingerprints';
  const offset = catalogSql.lastIndexOf(marker);
  if (offset < 0) throw new Error('Catalog SQL marker not found.');
  const query = catalogSql.slice(0, offset) + `
    select coalesce(jsonb_agg(jsonb_build_object(
      'kind', kind, 'object_count', object_count, 'fingerprint', fingerprint
    ) order by kind collate "C"), '[]'::jsonb)
    from (
      select kind, count(*)::integer as object_count,
        md5(string_agg(object_name || ':' || fingerprint, E'\\n' order by object_name collate "C")) as fingerprint
      from objects group by kind
    ) summary
  `;
  const result = psql(['-At', '-c', query]);
  if (result.status !== 0) throw new Error('Local catalog query failed: ' + sqlError(result));
  const detailQuery = catalogSql.slice(0, offset) + readFileSync('scripts/fixtures/catalog-detail-select.sql', 'utf8');
  const detailResult = psql(['-At', '-c', detailQuery]);
  if (detailResult.status !== 0) throw new Error('Local catalog detail query failed: ' + sqlError(detailResult));
  const recordedDetails = JSON.parse(readFileSync('scripts/fixtures/ptsas-catalog-details-2026-12-15.json', 'utf8'));
  const detailComparison = compareCatalogDetails(recordedDetails.details, JSON.parse(detailResult.stdout.trim()));
  const context = psql(['-At', '-c', "select jsonb_build_object('server_version_num', current_setting('server_version_num'), 'search_path', current_setting('search_path'))"]);
  if (context.status !== 0) throw new Error('Local catalog context query failed.');
  const recorded = JSON.parse(readFileSync('scripts/fixtures/ptsas-catalog-summary-2026-12-15.json', 'utf8'));
  const comparison = compareCatalogSummary(recorded.summary, JSON.parse(result.stdout.trim()));
  return { scope: 'recorded Production versus local reconstruction at recorded ledger',
    localContext: JSON.parse(context.stdout.trim()), productionContext: recorded.context, ...comparison, detailComparison };
}

// Reproduce only the three recorded function bodies in the isolated database.
// This experiment does not reproduce Production data or the full DDL history.
function simulateRecordedFunctionDrift() {
  const definitions = [
    sourceFunction('20270223000000_additional_operational_naming_series.sql',
      'CREATE OR REPLACE FUNCTION public.create_tenant_laundry_order(',
      'CREATE OR REPLACE FUNCTION public.create_tenant_laundry_order_pre_payload_guard('),
    sourceFunction('20261215000000_laundry_mutation_payload_guard.sql',
      'CREATE FUNCTION public.create_tenant_laundry_order(',
      'CREATE OR REPLACE FUNCTION public.create_tenant_laundry_order('),
    sourceFunction('20270224000000_ga_business_identifier_update_guard.sql',
      'CREATE OR REPLACE FUNCTION public.protect_ga_business_codes(',
      'CREATE OR REPLACE FUNCTION public.protect_ga_business_codes('),
  ];
  const install = psql(['-c', 'BEGIN;\n' + definitions.join('\n') + '\nCOMMIT;']);
  if (install.status !== 0) throw new Error('Local function drift simulation failed: ' + sqlError(install));
  const inspect = psql(['-At', '-c', `
    select coalesce(jsonb_agg(jsonb_build_object('name',p.proname,
      'body_hash',md5(replace(p.prosrc,chr(13)||chr(10),chr(10))),
      'security_definer',p.prosecdef,'config',p.proconfig) order by p.proname),'[]'::jsonb)
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prokind='f' and p.proname in (
      'create_tenant_laundry_order','create_tenant_laundry_order_pre_payload_guard','protect_ga_business_codes')
  `]);
  if (inspect.status !== 0) throw new Error('Local function drift verification failed.');
  const actual = JSON.parse(inspect.stdout.trim());
  const expected = JSON.parse(readFileSync('scripts/fixtures/ptsas-catalog-details-2026-12-15.json','utf8')).function_metadata;
  const verified = actual.length === expected.length && expected.every((row) => {
    const match = actual.find((item) => item.name === row.name);
    return match && match.body_hash === row.body_hash && match.security_definer === row.security_definer
      && JSON.stringify(match.config) === JSON.stringify(row.config);
  });
  if (!verified) throw new Error('Local simulated function metadata differs from the recorded snapshot.');
  return { verified: true, functions: actual.map((row) => row.name) };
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
  if (phase === 'baseline') report.productionCatalogComparison = compareProductionCatalog();
  if (phase === 'baseline' && process.env.ERP4_DIAGNOSTIC_SIMULATE_RECORDED_FUNCTION_DRIFT === 'true') {
    report.functionDriftSimulation = simulateRecordedFunctionDrift();
  }
  if (phase === 'baseline' && process.env.ERP4_DIAGNOSTIC_SYNTHETIC_FIXTURE === 'true') {
    const seed = psql(['-v', 'erp4_synthetic_guard=1', '-f', 'scripts/fixtures/synthetic-backup-seed.sql']);
    if (seed.status !== 0) throw new Error('Synthetic baseline fixture failed: ' + sqlError(seed));
    report.syntheticFixtureSeeded = true;
  }
}
if (process.env.ERP4_DIAGNOSTIC_TEST_GA_BRIDGE === 'true'
  && report.status === 'pending_replay_failed' && report.version === '20270412000000'
  && report.error.includes('manage_ga_inventory_item(')) {
  const experiment = { status: 'bridge_not_applied', pendingApplied: report.pendingApplied };
  report.bridgeExperiment = experiment;
  if (testGaBridge()) {
    experiment.gaBridgeApplied = true;
    experiment.status = 'replayed_with_local_bridge';
    for (const version of pending.slice(report.pendingApplied)) {
      let error = apply(version);
      if (error && version === '20270412000000'
        && error.includes('manage_marketplace_product_pre_payload_guard(') && testMarketplaceBridge()) {
        experiment.marketplaceBridgeApplied = true;
        error = apply(version);
      }
      if (error) {
        Object.assign(experiment, { status: 'replay_failed_after_local_bridge', version, error });
        break;
      }
      experiment.pendingApplied++;
    }
    if (experiment.status === 'replayed_with_local_bridge') {
      experiment.remainingChainsApplied = testRemainingFunctionChains();
      if (!experiment.remainingChainsApplied) experiment.status = 'additional_chain_experiment_failed';
    }
  }
}
if (report.syntheticFixtureSeeded &&
  (report.status === 'replayed' || report.bridgeExperiment?.status === 'replayed_with_local_bridge')) {
  const verify = psql(['-At', '-v', 'erp4_synthetic_guard=1', '-f', 'scripts/fixtures/synthetic-backup-verify.sql']);
  report.syntheticFixtureVerified = verify.status === 0;
  if (!report.syntheticFixtureVerified) {
    report.syntheticFixtureError = sqlError(verify);
    process.exitCode = 1;
  }
}
const output = JSON.stringify(report, null, 2);
console.log(output);
if (process.env.ERP4_DIAGNOSTIC_REPORT) writeFileSync(process.env.ERP4_DIAGNOSTIC_REPORT, output + '\n');
if (report.status !== 'replayed') console.log('::warning::Unassisted synthetic replay failed. Inspect bridgeExperiment. This is not a Production restore.');
