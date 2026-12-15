import assert from 'node:assert/strict';
import { compareCatalogSummary, compareCatalogDetails } from './lib/compare-catalog-summary.mjs';

const a = { kind: 'column', object_count: 2, fingerprint: 'a'.repeat(32) };
const b = { kind: 'function', object_count: 1, fingerprint: 'b'.repeat(32) };
assert.equal(compareCatalogSummary([a, b], [b, a]).status, 'matched');
assert.deepEqual(compareCatalogSummary([a, b], [{ ...a, fingerprint: 'c'.repeat(32) }]).differences, [
  { kind: 'column', productionCount: 2, localCount: 2 },
  { kind: 'function', productionCount: 1, localCount: 0 },
]);
assert.throws(() => compareCatalogSummary([a, a], [b]));
assert.throws(() => compareCatalogSummary([], [a]));
console.log('Catalog summary comparison tests passed.');

const detail = { kind: 'function_definition', name: 'public.f()', fingerprint: 'a'.repeat(32) };
assert.equal(compareCatalogDetails([detail], [detail])[0].changedCount, 0);
assert.equal(compareCatalogDetails([detail], [{ ...detail, fingerprint: 'b'.repeat(32) }])[0].changedCount, 1);
assert.equal(compareCatalogDetails([detail], [{ ...detail, name: 'public.g()' }])[0].missingCount, 1);
assert.throws(() => compareCatalogDetails([detail, detail], [detail]));
