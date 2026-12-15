import { readFileSync } from 'node:fs';
import { canonicalizeSqlStatement, splitSqlStatements } from './preflight-supabase-migrations.mjs';
import assert from 'node:assert/strict';
import { parseLoadOptions, percentile } from './load-test-erp4.mjs';

assert.equal(percentile([3, 1, 2, 4], .5), 2);
assert.equal(percentile([], .95), null);
assert.deepEqual(parseLoadOptions(['--target', 'vqe-hosted']).users, [1, 3, 5]);
assert.equal(parseLoadOptions(['--target', 'vqe-hosted']).rps, 1);
assert.equal(parseLoadOptions(['--target', 'vqe-local', '--identities', '5']).identities, 5);
assert.equal(parseLoadOptions(['--target', 'mock', '--users', '10,50,1000']).users[2], 1000);
for (const args of [
  ['--target', 'production'], ['--target', '__proto__'], ['--target', 'vqe-hosted', '--rps', '3'],
  ['--target', 'vqe-local', '--users', '101'], ['--users', '10,10'], ['--users', '5,1'],
  ['--identities', '2'], ['--target', 'vqe-hosted', '--identities', '6'],
  ['--target', 'vqe-local', '--identities', '11'], ['--inflight', '201'], ['--seconds', '0'], ['--backend-delay-ms', '-1'],
]) assert.throws(() => parseLoadOptions(args), JSON.stringify(args));
console.log('Load harness safeguards passed.');

const sql = readFileSync('docs/active/06_DATABASE/PTSAS_CONNECTION_CAPACITY_READ_ONLY.sql', 'utf8');
const statements = splitSqlStatements(sql).map(canonicalizeSqlStatement).filter(Boolean);
assert.equal(statements.length, 1);
assert.match(statements[0], /^WITH\b/i);
const code = statements[0].replace(/'(?:''|[^'])*'/g, "''");
assert.doesNotMatch(code, /\b(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|ALTER|DROP|CREATE|GRANT|REVOKE|CALL|EXECUTE|COPY|INTO|pg_sleep|dblink)\b/i);
assert.match(code, /pg_catalog\.pg_stat_activity/i);
assert.doesNotMatch(code, /\b(?:query|usename|client_addr|application_name)\b/i);
