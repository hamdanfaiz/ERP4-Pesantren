import assert from 'node:assert/strict';
import { compareMigrationInventory, fingerprintPendingSql } from './compare-ptsas-migration-inventory.mjs';
import { createHash } from 'node:crypto';

const files = ['20260101000000_initial.sql', '20260201000000_next.sql', '20260301000000_last.sql'];
const report = compareMigrationInventory(files, [{ version: '20260201000000', name: 'next' }]);
assert.equal(report.sourceCount, 3);
assert.equal(report.appliedCount, 1);
assert.deepEqual(report.outOfOrder, ['20260101000000']);
assert.deepEqual(report.pending.map(row => row.name), ['initial', 'last']);
assert.equal(report.productionAuthorized, false);
const mismatch = compareMigrationInventory(files, [{ version: '20260101000000', name: null },
  { version: '20260201000000', name: 'different' }, { version: '20260401000000', name: 'unknown' }]);
assert.deepEqual(mismatch.missingNames, ['20260101000000']);
assert.deepEqual(mismatch.nameDifferences, ['20260201000000']);
assert.deepEqual(mismatch.missingSource, ['20260401000000']);
assert.throws(() => compareMigrationInventory(files, [{ version: '20260101000000' }, { version: '20260101000000' }]));
assert.throws(() => compareMigrationInventory([...files, files[0]], [{ version: '20260101000000' }]));
assert.throws(() => compareMigrationInventory(files, []));
const fingerprint = fingerprintPendingSql([{ file: 'a.sql' }, { file: 'b.sql' }],
  file => file === 'a.sql' ? 'SELECT 1;\r\n' : 'SELECT 2;\n');
assert.equal(fingerprint.sha256, createHash('sha256').update('SELECT 1;\nSELECT 2;\n').digest('hex'));
assert.deepEqual(fingerprint.files.map(row => row.file), ['a.sql', 'b.sql']);
assert.notEqual(fingerprint.files[0].sha256, fingerprint.files[1].sha256);
console.log('Inventaris migrasi lulus.');
