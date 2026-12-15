import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const db = process.env.ERP4_DIAGNOSTIC_DB_URL || '';
if (process.env.ERP4_DIAGNOSTIC_LOCAL_ONLY !== 'true'
  || !/^postgresql:\/\/postgres:postgres@127\.0\.0\.1:\d+\/postgres$/.test(db)) {
  throw new Error('An explicitly opted-in local Supabase database is required.');
}
const [mode, snapshotPath, reportPath] = process.argv.slice(2);
if (!['capture', 'compare'].includes(mode) || !snapshotPath || (mode === 'compare' && !reportPath)) {
  throw new Error('Expected capture or compare and local output paths.');
}
const run = spawnSync('psql', [db, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-f', 'scripts/fixtures/public-catalog-fingerprint.sql'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...process.env, PGCONNECT_TIMEOUT: '5' } });
if (run.status !== 0) throw new Error('Local catalog fingerprint query failed.');
const rows = run.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
const catalog = Object.fromEntries(rows.map((r) => [r.kind + ':' + r.key, r.hash]));
if (!rows.length || Object.keys(catalog).length !== rows.length) throw new Error('Invalid local catalog fingerprint.');
if (mode === 'capture') {
  writeFileSync(snapshotPath, JSON.stringify(catalog));
  console.log('Captured local synthetic catalog fingerprints.');
} else {
  const replayed = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const changed = Object.keys(catalog).filter((key) => key in replayed && catalog[key] !== replayed[key]);
  const onlyCanonical = Object.keys(catalog).filter((key) => !(key in replayed));
  const onlyReplayed = Object.keys(replayed).filter((key) => !(key in catalog));
  const report = {
    scope: 'public catalog after synthetic bridge versus clean source replay',
    changed: changed.length, onlyCanonical: onlyCanonical.length, onlyReplayed: onlyReplayed.length,
    examples: { changed: changed.slice(0, 40), onlyCanonical: onlyCanonical.slice(0, 40), onlyReplayed: onlyReplayed.slice(0, 40) },
  };
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (changed.length || onlyCanonical.length || onlyReplayed.length) {
    console.log('::warning::Synthetic replay catalog differs from a clean source replay.');
  }
}
