import assert from 'node:assert/strict';
import { compareMigrationInventory } from './compare-ptsas-migration-inventory.mjs';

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
console.log('Inventaris migrasi lulus.');
