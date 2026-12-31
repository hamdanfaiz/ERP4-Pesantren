import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalizeSqlStatement, splitSqlStatements } from './preflight-supabase-migrations.mjs';
import { buildInventory, inventorySql, classifyStatement } from './inventory-ptsas-migration-risk.mjs';

const pinned = JSON.parse(readFileSync('scripts/fixtures/ptsas-migration-risk-2026-12-31-r131.json', 'utf8'));
const currentPlan = JSON.parse(readFileSync('scripts/fixtures/ptsas-cutover-rehearsal-2026-12-31-r131.json', 'utf8'));
const actual = buildInventory();
assert.deepEqual(actual, pinned);
const previous = JSON.parse(readFileSync('scripts/fixtures/ptsas-migration-risk-2026-12-15.json', 'utf8'));
const approvedHashChanges = new Set(['20270412000000']);
const observedHashChanges = new Set();
assert.equal(actual.migrations.slice(0, previous.migrations.length).length, previous.migrations.length);
for (let index = 0; index < previous.migrations.length; index += 1) {
  const current = actual.migrations[index];
  const historical = previous.migrations[index];
  if (approvedHashChanges.has(current.version)) {
    assert.equal(current.version, historical.version);
    assert.equal(current.file, historical.file);
    assert.notEqual(current.sha256, historical.sha256, `approved migration revision ${current.version} must remain visible`);
    observedHashChanges.add(current.version);
  } else {
    assert.deepEqual(current, historical);
  }
}
assert.deepEqual([...observedHashChanges].sort(), [...approvedHashChanges].sort());
assert.equal(actual.migrations.length, currentPlan.pending_count);
assert.equal(new Set(actual.migrations.map(m => m.version)).size, currentPlan.pending_count);
assert.deepEqual(inventorySql("-- note\n/* outer /* inner */ done */\nINSERT INTO x VALUES ('DELETE;');\nCREATE FUNCTION f() RETURNS void AS $$ BEGIN UPDATE x SET y=1; END; $$ LANGUAGE plpgsql;\nDO $$ BEGIN DELETE FROM x; END; $$;"),
  [{ line: 3, category: 'data-write' }, { line: 4, category: 'function-code' }, { line: 5, category: 'dynamic-block' }]);
assert.equal(classifyStatement('LOCK TABLE x IN SHARE ROW EXCLUSIVE MODE'), 'table-lock');
assert.equal(classifyStatement('DROP POLICY x ON y'), 'access-control');
assert.equal(classifyStatement('ALTER TABLE x FORCE ROW LEVEL SECURITY'), 'access-control');
assert.equal(classifyStatement('CREATE UNIQUE INDEX x ON y(z)'), 'unique-index');
assert.equal(classifyStatement('ALTER TABLE x ADD CONSTRAINT y FOREIGN KEY (a) REFERENCES z(a)'), 'schema-change-review');
assert.equal(classifyStatement('SELECT some_mutating_function()'), 'query-review');
assert.equal(classifyStatement('GRANT EXECUTE ON FUNCTION f() TO service_role'), 'access-control');
assert.throws(() => buildInventory(undefined, { ...currentPlan, pending_in_source_order: [{ ...actual.migrations[0], sha256: '0'.repeat(64) }] }), /Sidik/);
assert.ok(actual.counts['data-write'] > 0 && actual.counts['schema-change-review'] > 0);
const preflight = readFileSync('docs/active/06_DATABASE/PTSAS_AGGREGATE_PREFLIGHT_READ_ONLY.sql', 'utf8');
const statements = splitSqlStatements(preflight).map(canonicalizeSqlStatement).filter(Boolean);
assert.equal(statements.length, 1);
assert.match(statements[0], /^WITH\b/i);
assert.doesNotMatch(statements[0], /\b(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|ALTER|DROP|CREATE|GRANT|REVOKE|CALL|EXECUTE|COPY|INTO|pg_sleep|dblink)\b/i);
assert.match(statements[0], /\) AS aggregate_preflight$/i);
console.log(JSON.stringify({ migrations: actual.migrations.length, counts: actual.counts }));
