import assert from 'node:assert/strict';
import { buildPtsasBridge } from './lib/ptsas-bridge-candidates.mjs';
import { canonicalizeSqlStatement, splitSqlStatements } from './preflight-supabase-migrations.mjs';

const expected = {
  ga: ['manage_ga_inventory_item_with_legacy_code', 'manage_ga_inventory_item'],
  marketplace: ['manage_marketplace_product_pre_payload_guard', 'manage_marketplace_product_with_legacy_sku',
    'manage_marketplace_product', 'GRANT EXECUTE'],
  remaining: ['create_tenant_laundry_order_pre_payload_guard', 'create_tenant_laundry_order_with_naming_series',
    'manage_cooperative_supplier', 'manage_waqf_asset', 'record_donation', 'GRANT EXECUTE'],
};
for (const [kind, markers] of Object.entries(expected)) {
  const sql = buildPtsasBridge(kind);
  const statements = splitSqlStatements(sql).map(canonicalizeSqlStatement).filter(Boolean);
  assert.equal(statements[0], 'BEGIN');
  assert.equal(statements.at(-1), 'COMMIT');
  assert.ok(statements.some(s => /^CREATE OR REPLACE FUNCTION\b/i.test(s)));
  assert.ok(statements.every(s => /^(?:BEGIN|COMMIT|CREATE OR REPLACE FUNCTION|REVOKE|GRANT)\b/i.test(s)));
  for (const marker of markers) assert.ok(sql.includes(marker), kind + ': ' + marker);
}
assert.throws(() => buildPtsasBridge('production'), /tidak dikenal/);
console.log('Kandidat bridge diagnostik dan batas pernyataan terverifikasi.');
