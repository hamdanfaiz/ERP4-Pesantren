import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = value => createHash('sha256').update(value).digest('hex');

/** Match the LF-normalized SQL used in the isolated replay, in version order. */
export function fingerprintPendingSql(pending, readSql) {
  const combined = createHash('sha256');
  const files = pending.map(({ file }) => {
    const sql = readSql(file).replace(/\r\n/g, '\n');
    combined.update(sql);
    return { file, sha256: sha256(sql) };
  });
  return { files, sha256: combined.digest('hex') };
}

/** Compare metadata only. This cannot establish DDL or data equivalence. */
export function compareMigrationInventory(files, ledger) {
  if (!Array.isArray(files) || !Array.isArray(ledger) || !ledger.length) throw new Error('Inventaris tidak valid.');
  const source = new Map();
  for (const file of files) {
    const match = /^(\d{14})_([a-z0-9_]+)\.sql$/.exec(file);
    if (!match || source.has(match[1])) throw new Error('Nama atau versi migrasi sumber tidak valid.');
    source.set(match[1], { version: match[1], name: match[2], file });
  }
  const applied = new Map();
  for (const row of ledger) {
    if (!row || typeof row.version !== 'string' || !/^\d{14}$/.test(row.version)
      || applied.has(row.version) || (row.name != null && typeof row.name !== 'string')) {
      throw new Error('Versi ledger tidak valid atau duplikat.');
    }
    applied.set(row.version, row.name || null);
  }
  const versions = [...applied.keys()].sort();
  const highWater = versions.at(-1);
  const missingSource = versions.filter(v => !source.has(v));
  const missingNames = versions.filter(v => !applied.get(v));
  const nameDifferences = versions.filter(v => source.has(v) && applied.get(v) && applied.get(v) !== source.get(v).name);
  const pending = [...source.values()].filter(row => !applied.has(row.version)).sort((a, b) => a.version.localeCompare(b.version));
  const outOfOrder = pending.filter(row => row.version <= highWater).map(row => row.version);
  return { sourceCount: source.size, appliedCount: applied.size, highWater, missingSource, missingNames,
    nameDifferences, outOfOrder, pending, productionAuthorized: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Gunakan: node scripts/compare-ptsas-migration-inventory.mjs ledger.json');
    const folder = path.join(root, 'supabase', 'migrations');
    const files = readdirSync(folder).filter(name => name.endsWith('.sql')).sort();
    const ledger = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
    const report = compareMigrationInventory(files, ledger);
    const inventory = files.map(file => ({ file, sha256: sha256(readFileSync(path.join(folder, file), 'utf8').replace(/\r\n/g, '\n')) }));
    const pendingSql = fingerprintPendingSql(report.pending, file => readFileSync(path.join(folder, file), 'utf8'));
    console.log(JSON.stringify({ ...report, sourceSha256: sha256(JSON.stringify(inventory)), pendingSql }, null, 2));
    if (report.missingSource.length || report.nameDifferences.length || report.outOfOrder.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
