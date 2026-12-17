import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function sourceFunction(file, declaration, replacement) {
  const sql = readFileSync(join('supabase/migrations', file), 'utf8');
  const start = sql.indexOf(declaration);
  const end = sql.indexOf('$$;', start);
  if (start < 0 || end < 0) throw new Error('Cannot locate source function for local bridge experiment.');
  return sql.slice(start, end + 3).replace(declaration, replacement);
}
function buildGaBridge() {
  const legacy = sourceFunction('20261222000000_ga_inventory_event_payload_guard.sql',
    'CREATE OR REPLACE FUNCTION public.manage_ga_inventory_item(',
    'CREATE OR REPLACE FUNCTION public.manage_ga_inventory_item_with_legacy_code(');
  const wrapper = sourceFunction('20270222000000_extend_naming_series_business_identifiers.sql',
    'CREATE FUNCTION public.manage_ga_inventory_item(', 'CREATE OR REPLACE FUNCTION public.manage_ga_inventory_item(');
  return 'BEGIN;\n' + legacy + '\n' + wrapper + '\nCOMMIT;';
}

function buildMarketplaceBridge() {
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
  return 'BEGIN;\n' + original + '\n' + guarded + '\n' + wrapper + '\n' + acl + '\nCOMMIT;';
}

function buildRemainingBridge() {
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
  return 'BEGIN;\n' + [...definitions, ...acl].join('\n') + '\nCOMMIT;';
}

// SQL candidates only. No database connection or execution is performed here.
export function buildPtsasBridge(kind) {
  if (kind === 'ga') return buildGaBridge();
  if (kind === 'marketplace') return buildMarketplaceBridge();
  if (kind === 'remaining') return buildRemainingBridge();
  throw new Error('Jenis bridge diagnostik tidak dikenal.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== '--emit' || !['ga','marketplace','remaining'].includes(process.argv[3])) {
    throw new Error('Gunakan --emit ga|marketplace|remaining. SQL ini hanya kandidat diagnostik.');
  }
  console.log('-- Kandidat diagnostik lokal. Jangan terapkan ke Production tanpa peninjauan dan pemulihan terisolasi.');
  console.log(buildPtsasBridge(process.argv[3]));
}
