import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export function compareCatalogs(expected, actual) {
  const kinds = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
  return kinds.map((kind) => {
    const a = expected[kind] ?? {};
    const b = actual[kind] ?? {};
    const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return {
      kind, expectedCount: Object.keys(a).length, actualCount: Object.keys(b).length,
      missing: names.filter((name) => !(name in b)),
      extra: names.filter((name) => !(name in a)),
      changed: names.filter((name) => name in a && name in b && a[name] !== b[name]),
    };
  });
}

function loadCatalog(path) {
  const value = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) {
    throw new Error('Expected a nonempty catalog object.');
  }
  for (const objects of Object.values(value)) {
    if (!objects || typeof objects !== 'object' || Array.isArray(objects)
      || Object.values(objects).some((fingerprint) => typeof fingerprint !== 'string')) {
      throw new Error('Invalid catalog fingerprints.');
    }
  }
  return value;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--self-test') {
    const result = compareCatalogs({ column: { a: '1', b: '2' } }, { column: { a: '3', c: '4' } });
    assert.deepEqual(result[0], {
      kind: 'column', expectedCount: 2, actualCount: 2,
      missing: ['b'], extra: ['c'], changed: ['a'],
    });
    assert.equal(compareCatalogs({ function: { f: 'x' } }, { function: { f: 'x' } })[0].changed.length, 0);
    console.log('Catalog comparison self-test passed.');
  } else {
    if (process.argv.length !== 4) {
      console.error('Usage: node scripts/compare-schema-rehearsal-catalog.mjs expected.json actual.json');
      process.exitCode = 2;
    } else {
      try {
        const result = compareCatalogs(loadCatalog(process.argv[2]), loadCatalog(process.argv[3]));
        console.log(JSON.stringify(result, null, 2));
        if (result.some((kind) => kind.missing.length || kind.extra.length || kind.changed.length)) process.exitCode = 1;
      } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
      }
    }
  }
}
