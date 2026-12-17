import assert from 'node:assert/strict';
import { compareCatalogFingerprints } from './lib/compare-catalog-fingerprints.mjs';

assert.equal(compareCatalogFingerprints({ 'column:a': '1' }, { 'column:a': '1' }).blocking, false);
const position = compareCatalogFingerprints({ 'column_position:a': '1' }, { 'column_position:a': '2' });
assert.equal(position.blocking, false);
assert.deepEqual(position.byKind, { column_position: 1 });
assert.equal(compareCatalogFingerprints({ 'column:a': '1' }, { 'column:a': '2' }).blocking, true);
assert.equal(compareCatalogFingerprints({ 'function:a': '1' }, { 'function:a': '2' }).blocking, true);
assert.equal(compareCatalogFingerprints({ 'policy:a': '1' }, {}).blocking, true);
assert.equal(compareCatalogFingerprints({}, { 'trigger:a': '1' }).blocking, true);
console.log('Catalog fingerprint comparison tests passed.');
