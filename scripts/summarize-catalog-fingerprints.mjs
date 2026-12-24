import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

// Input is the JSON-lines output of scripts/fixtures/public-catalog-fingerprint.sql.
export function summarizeCatalog(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('Catalog kosong.');
  const groups = new Map();
  for (const row of rows) {
    if (!row || !/^[a-z_]+$/.test(row.kind) || typeof row.key !== 'string' || !row.key
      || !/^[0-9a-f]{32}$/.test(row.hash)) throw new Error('Fingerprint katalog tidak valid.');
    const group = groups.get(row.kind) ?? new Map();
    if (group.has(row.key)) throw new Error('Identitas katalog duplikat.');
    group.set(row.key, row.hash);
    groups.set(row.kind, group);
  }
  const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  return [...groups].sort(([a], [b]) => order(a, b)).map(([kind, group]) => {
    const digest = createHash('md5');
    for (const [key, hash] of [...group].sort(([a], [b]) => order(a, b))) digest.update(JSON.stringify([key, hash]) + '\n');
    return { kind, object_count: group.size, fingerprint: digest.digest('hex') };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--self-test') {
    const a = { kind: 'column', key: 'a', hash: '1'.repeat(32) };
    const b = { kind: 'column', key: 'b', hash: '2'.repeat(32) };
    assert.deepEqual(summarizeCatalog([a, b]), summarizeCatalog([b, a]));
    assert.notDeepEqual(summarizeCatalog([a]), summarizeCatalog([a, b]));
    assert.throws(() => summarizeCatalog([a, a]));
    assert.throws(() => summarizeCatalog([]));
    console.log('Ringkasan katalog lulus.');
  } else {
    try {
      const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
      const rows = [];
      for await (const line of lines) if (line.trim()) rows.push(JSON.parse(line));
      const summary = summarizeCatalog(rows);
      if (process.argv[2] === '--comparison-details' || process.argv[2] === '--latest-function-details') {
        const latestFunctionsOnly = process.argv[2] === '--latest-function-details';
        const details = rows.filter(row => latestFunctionsOnly
          ? ['function_body', 'function_properties'].includes(row.kind)
          : ['function', 'function_body', 'function_properties', 'relation_acl'].includes(row.kind));
        for (let i = 0; i < details.length; i += 40) {
          const label = latestFunctionsOnly ? 'VQE_LATEST_SOURCE_FUNCTION_DETAILS' : 'VQE_SOURCE_CATALOG_DETAILS';
          console.log(label + '=' + JSON.stringify(details.slice(i, i + 40)));
        }
      } else console.log(JSON.stringify(summary));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
