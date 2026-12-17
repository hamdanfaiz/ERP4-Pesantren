import { readFileSync } from 'node:fs';
import { buildPtsasCatalogQuery, comparePtsasSnapshot, PTSAS_PROJECT_REF } from './lib/ptsas-catalog-drift.mjs';

const readJson = (url) => JSON.parse(readFileSync(url, 'utf8').replace(/^\uFEFF/, ''));
const source = new URL('../docs/active/06_DATABASE/SCHEMA_REHEARSAL_CATALOG_READ_ONLY.sql', import.meta.url);
const reference = new URL('./fixtures/ptsas-catalog-summary-2026-12-15.json', import.meta.url);
const ledgerReference = new URL('./fixtures/ptsas-ledger-summary-2026-12-16.json', import.meta.url);
const args = process.argv.slice(2);

try {
  if (args.length === 1 && args[0] === '--sql') {
    console.log('-- Read-only catalog and migration ledger metadata. Run on PTSAS only.');
    console.log(buildPtsasCatalogQuery(readFileSync(source, 'utf8')));
  } else if (args.length === 4 && args[0] === '--check' && args[2] === '--project-ref') {
    const input = readJson(args[1] === '-' ? 0 : args[1]);
    if (Array.isArray(input) && input.length !== 1) throw new Error('Expected one snapshot row.');
    const row = Array.isArray(input) ? input[0] : input;
    if (!row) throw new Error('Missing snapshot.');
    const snapshot = row.snapshot ?? row;
    const result = comparePtsasSnapshot(readJson(reference), readJson(ledgerReference), snapshot, args[3]);
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== 'matched') process.exitCode = 1;
  } else {
    console.error('Usage: node scripts/check-ptsas-catalog-drift.mjs --sql | --check <json-file|-> --project-ref ' + PTSAS_PROJECT_REF);
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
