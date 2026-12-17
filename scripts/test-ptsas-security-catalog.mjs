import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { canonicalizeSqlStatement, splitSqlStatements } from './preflight-supabase-migrations.mjs';

const sql = readFileSync('docs/active/06_DATABASE/PTSAS_SECURITY_CATALOG_READ_ONLY.sql', 'utf8');
const statements = splitSqlStatements(sql).map(canonicalizeSqlStatement).filter(Boolean);
assert.equal(statements.length, 1);
assert.match(statements[0], /^WITH\b/i);
const withoutLiterals = statements[0].replace(/'(?:''|[^'])*'/g, "''");
assert.doesNotMatch(withoutLiterals, /\b(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|ALTER|DROP|CREATE|GRANT|REVOKE|CALL|EXECUTE|COPY|INTO|pg_sleep|dblink)\b/i);
assert.match(statements[0], /AS security_catalog$/i);
assert.match(statements[0], /pg_catalog\.pg_policy/i);

const source = readFileSync('supabase/migrations/20261023000000_tenant_profile_foundation.sql', 'utf8').replace(/\r\n/g, '\n');
const expected = {
  current_tenant_id: 'abc1fd30700f15b0f6782f431f6b014a',
  current_app_role: '54b8b8a46a53d9e680aaa93708838137',
  has_module_access: '3a115819d3c8b174e80a0db8ec3759a5',
  is_tenant_admin: '7c2e871f0edfaaf326607a3747aa7dfd',
};
for (const [name, digest] of Object.entries(expected)) {
  const start = source.indexOf('CREATE OR REPLACE FUNCTION public.' + name + '(');
  assert.ok(start >= 0, name);
  const bodyStart = source.indexOf('AS $$', start);
  assert.ok(bodyStart >= 0, name);
  const bodyEnd = source.indexOf('$$', bodyStart + 5);
  assert.ok(bodyEnd > bodyStart, name);
  assert.equal(createHash('md5').update(source.slice(bodyStart + 5, bodyEnd)).digest('hex'), digest, name);
}
console.log('Katalog baca-saja dan sidik fungsi sumber terverifikasi.');
