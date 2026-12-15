import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalizeMigrationStatements } from './preflight-supabase-migrations.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const snapshot = JSON.parse(readFileSync(path.join(root, 'scripts/fixtures/ptsas-ledger-statement-review-2026-12-15.json'), 'utf8'));
assert.equal(snapshot.project_ref, 'ptsasgdvgrbdtgyqieie');
assert.equal(snapshot.rows.length, 100);
assert.equal(new Set(snapshot.rows.map((row) => row.version)).size, snapshot.rows.length);

for (const row of snapshot.rows) {
  assert.match(row.version, /^\d{14}$/);
  assert.match(row.source_name, /^[a-z0-9_]+$/);
  const file = path.join(root, 'supabase/migrations', `${row.version}_${row.source_name}.sql`);
  const statements = canonicalizeMigrationStatements(readFileSync(file, 'utf8'));
  const hash = createHash('sha256').update(JSON.stringify(statements)).digest('hex');
  assert.equal(hash, row.source_sha256, `Historical migration changed: ${row.version}`);
  assert.equal(statements.length, row.source_statement_count, `Statement count changed: ${row.version}`);
  if (row.status === 'match') {
    assert.equal(row.ledger_name, row.source_name);
    assert.equal(row.ledger_sha256, hash);
    assert.equal(row.ledger_statement_count, statements.length);
  } else if (row.status === 'missing_metadata') {
    assert.equal(row.ledger_name, null);
    assert.equal(row.ledger_sha256, null);
    assert.equal(row.ledger_statement_count, null);
  } else {
    assert.equal(row.status, 'different');
    assert.match(row.ledger_sha256, /^[a-f0-9]{64}$/);
    assert.notEqual(row.ledger_sha256, hash);
  }
}
console.log('Historical PTSAS ledger review matches the pinned source migrations.');
