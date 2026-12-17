import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function indexRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('Expected a nonempty fingerprint array.');
  const indexed = new Map();
  for (const row of rows) {
    if (!row || !/^public\.[a-z0-9_]+\(uuid,uuid,jsonb\)$/.test(row.signature || '')
      || typeof row.present !== 'boolean' || indexed.has(row.signature)
      || (row.present && (!/^[a-f0-9]{32}$/.test(row.definition_hash || '')
        || ['service_execute', 'anon_execute', 'authenticated_execute'].some((key) => typeof row[key] !== 'boolean')))) {
      throw new Error('Invalid or duplicate function fingerprint.');
    }
    indexed.set(row.signature, row);
  }
  return indexed;
}

export function compareFunctionFingerprints(source, actual) {
  const expected = indexRows(source);
  const observed = indexRows(actual);
  const differences = [];
  for (const [signature, baseline] of expected) {
    const current = observed.get(signature);
    if (!current) throw new Error('The actual snapshot does not cover the same signatures.');
    const fields = ['present', 'definition_hash', 'service_execute', 'anon_execute', 'authenticated_execute'];
    const changed = fields.filter((field) => baseline[field] !== current[field]);
    if (changed.length) differences.push({ signature, changed });
  }
  if (observed.size !== expected.size) throw new Error('The actual snapshot has unexpected signatures.');
  return differences;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url && process.argv.includes('--self-test')) {
  const row = {
    signature: 'public.test_function(uuid,uuid,jsonb)', present: true,
    definition_hash: 'a'.repeat(32), service_execute: true, anon_execute: false, authenticated_execute: false,
  };
  assert.deepEqual(compareFunctionFingerprints([row], [row]), []);
  assert.deepEqual(compareFunctionFingerprints([row], [{ ...row, service_execute: false }])[0].changed, ['service_execute']);
  assert.throws(() => compareFunctionFingerprints([row], [row, row]));
  console.log('Function fingerprint comparison tests passed.');
} else if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [sourcePath, actualPath] = process.argv.slice(2);
  if (!sourcePath || !actualPath) throw new Error('Provide source and actual fingerprint JSON paths.');
  const differences = compareFunctionFingerprints(
    JSON.parse(readFileSync(sourcePath, 'utf8')), JSON.parse(readFileSync(actualPath, 'utf8')),
  );
  console.log(JSON.stringify({ differenceCount: differences.length, differences }, null, 2));
  if (differences.length) process.exitCode = 2;
}
