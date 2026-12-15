import assert from 'node:assert/strict';
import { readSurahCatalog, buildTahfidzPreflight } from './preflight-ptsas-tahfidz.mjs';
import { canonicalizeSqlStatement, splitSqlStatements } from './preflight-supabase-migrations.mjs';

const catalog = readSurahCatalog();
assert.equal(catalog.length, 114);
assert.equal(catalog.reduce((sum, row) => sum + row.ayah_count, 0), 6236);
const statements = splitSqlStatements(buildTahfidzPreflight()).map(canonicalizeSqlStatement).filter(Boolean);
assert.equal(statements.length, 1);
assert.match(statements[0], /^WITH catalog/i);
assert.doesNotMatch(statements[0], /\b(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|ALTER|DROP|CREATE|GRANT|REVOKE|CALL|EXECUTE|COPY|INTO|pg_sleep|dblink)\b/i);
assert.match(buildTahfidzPreflight([{ surah_number: 1, name_latin: "A'B", ayah_count: 7 }]), /A''B/);
assert.match(statements[0], /projection_rows_upper_bound/);
console.log('PTSAS Tahfidz aggregate preflight generation passed.');
