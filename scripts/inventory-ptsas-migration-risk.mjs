import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { canonicalizeSqlStatement, splitSqlStatements } from './preflight-supabase-migrations.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(path.join(root, 'scripts/fixtures/ptsas-cutover-rehearsal-2026-12-31-r131.json'), 'utf8'));

export function classifyStatement(statement) {
  const sql = canonicalizeSqlStatement(statement);
  if (!sql) return null;
  if (/^(?:CREATE (?:OR REPLACE )?(?:FUNCTION|PROCEDURE)|DO)\b/i.test(sql))
    return /^DO\b/i.test(sql) ? 'dynamic-block' : 'function-code';
  if (/^(?:INSERT|UPDATE|DELETE|MERGE|COPY|TRUNCATE)\b/i.test(sql)) return 'data-write';
  if (/^(?:WITH|SELECT|CALL|EXECUTE)\b/i.test(sql)) return 'query-review';
  if (/^LOCK TABLE\b/i.test(sql)) return 'table-lock';
  if (/^(?:GRANT|REVOKE|CREATE POLICY|ALTER POLICY|DROP POLICY)\b/i.test(sql)) return 'access-control';
  if (/^ALTER TABLE\b/i.test(sql) && /\b(?:ROW LEVEL SECURITY|FORCE ROW LEVEL SECURITY)\b/i.test(sql)) return 'access-control';
  if (/^CREATE (?:OR REPLACE )?TRIGGER\b/i.test(sql)) return 'trigger';
  if (/^CREATE (?:UNIQUE )?INDEX\b/i.test(sql)) return /^CREATE UNIQUE INDEX\b/i.test(sql) ? 'unique-index' : 'index-build';
  if (/^(?:DROP|ALTER (?:TABLE|TYPE|SCHEMA|SEQUENCE|INDEX|FUNCTION|VIEW))\b/i.test(sql)) {
    if (/^DROP\b|\b(?:DROP|RENAME|ALTER COLUMN|VALIDATE CONSTRAINT|ADD CONSTRAINT|SET NOT NULL|TYPE)\b/i.test(sql))
      return 'schema-change-review';
    return 'schema-change';
  }
  if (/^(?:CREATE|COMMENT|SET|RESET|BEGIN|COMMIT)\b/i.test(sql)) return 'other-ddl-or-setting';
  return 'unclassified';
}

function leadingTriviaLength(text) {
  let i = 0;
  for (;;) {
    if (/\s/.test(text[i] ?? '') && i < text.length) { i++; continue; }
    if (text.startsWith('--', i)) {
      const end = text.indexOf('\n', i + 2);
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    if (text.startsWith('/*', i)) {
      let depth = 1; i += 2;
      while (depth && i < text.length) {
        if (text.startsWith('/*', i)) { depth++; i += 2; }
        else if (text.startsWith('*/', i)) { depth--; i += 2; }
        else i++;
      }
      continue;
    }
    return i;
  }
}

export function inventorySql(sql) {
  const normalized = sql.replace(/\r\n/g, '\n');
  let cursor = 0;
  const findings = [];
  for (const statement of splitSqlStatements(normalized)) {
    const offset = normalized.indexOf(statement, cursor);
    if (offset < 0) throw new Error('Lokasi pernyataan SQL tidak ditemukan.');
    cursor = offset + statement.length;
    const category = classifyStatement(statement);
    if (!category) continue;
    const start = offset + leadingTriviaLength(statement);
    const line = normalized.slice(0, start).split('\n').length;
    findings.push({ line, category });
  }
  return findings;
}

export function buildInventory(base = root, plan = manifest) {
  if (plan.project_ref !== 'ptsasgdvgrbdtgyqieie') throw new Error('Target inventaris tidak sesuai.');
  const counts = {};
  const migrations = plan.pending_in_source_order.map(({ version, file, sha256 }) => {
    if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(file) || !file.startsWith(version + '_')) throw new Error('Nama migrasi tidak sesuai.');
    const sql = readFileSync(path.join(base, 'supabase/migrations', file), 'utf8').replace(/\r\n/g, '\n');
    if (createHash('sha256').update(sql).digest('hex') !== sha256) throw new Error('Sidik migrasi tidak sesuai: ' + version);
    const findings = inventorySql(sql);
    for (const { category } of findings) counts[category] = (counts[category] ?? 0) + 1;
    return { version, file, sha256, findings };
  });
  return { format: 1, scope: 'Static review of top-level SQL statements only; function bodies and runtime effects require separate review.', counts, migrations };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== '--emit') throw new Error('Gunakan --emit untuk menghasilkan inventaris baca-saja.');
  process.stdout.write(JSON.stringify(buildInventory(), null, 2) + '\n');
}
