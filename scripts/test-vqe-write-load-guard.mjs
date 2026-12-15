import assert from 'node:assert/strict';
import { runHostedWriteSmoke, hostedVqeOrigin } from './test-vqe-hosted-write-smoke.mjs';
import { assertWriteLoadTarget, assertBuildMatches, runWriteLevels, runWriteOverload, writeLevels, wavesPerLevel } from './load-test-vqe-writes.mjs';

const env = { ERP4_SUPABASE_TEST_TARGET: 'staging', ERP4_ALLOW_STAGING_MUTATIONS: 'true',
  SUPABASE_PROJECT_REF: 'vqemuyzveuirlkvdggjd', SUPABASE_URL: 'https://vqemuyzveuirlkvdggjd.supabase.co' };
assert.doesNotThrow(() => assertWriteLoadTarget(env));
assert.doesNotThrow(() => assertBuildMatches({ scope: 'erp4-runtime-v2', sourceSha256: 'abc' }, 'abc'));
assert.throws(() => assertBuildMatches({ scope: 'erp4-runtime-v2', sourceSha256: 'old' }, 'abc'));
assert.throws(() => assertBuildMatches({ scope: 'other', sourceSha256: 'abc' }, 'abc'));
for (const changed of [
  { ERP4_SUPABASE_TEST_TARGET: 'local' }, { ERP4_ALLOW_STAGING_MUTATIONS: 'false' },
  { SUPABASE_PROJECT_REF: 'ptsasgdvgrbdtgyqieie' },
  { SUPABASE_URL: 'https://ptsasgdvgrbdtgyqieie.supabase.co' },
  { SUPABASE_URL: 'https://vqemuyzveuirlkvdggjd.supabase.co.evil.test' },
  { SUPABASE_URL: 'https://vqemuyzveuirlkvdggjd.supabase.co/rest' },
]) assert.throws(() => assertWriteLoadTarget({ ...env, ...changed }));
assert.throws(() => assertWriteLoadTarget(env, ['--target', 'production']));
assert.deepEqual(writeLevels, [2, 4, 8]);
assert.equal(wavesPerLevel, 2);

const records = [];
const fake = async (_url, options) => {
  if (options.method === 'POST') {
    const { record } = JSON.parse(options.body);
    const saved = { ...record, id: String(records.length + 1) };
    records.push(saved);
    return { status: 201, json: async () => ({ record: saved }) };
  }
  return { status: 200, json: async () => ({ records: [...records] }) };
};
const result = await runWriteLevels('http://127.0.0.1', ['test'], fake);
assert.equal(result.verifiedRecords, 28);
assert.equal(result.results.length, 3);
await assert.rejects(() => runWriteLevels('http://127.0.0.1', [], fake));
await assert.rejects(() => runWriteLevels('http://127.0.0.1', ['test'], async () => { throw Error('offline'); }));


const overloadRecords = [];
let admitted = false;
const overloadFetch = async (_url, options = {}) => {
  const headers = new Headers();
  if (options.method === 'POST') {
    if (admitted) {
      headers.set('retry-after', '1');
      return { status: 503, headers, json: async () => ({ code: 'SERVER_BUSY' }) };
    }
    admitted = true;
    overloadRecords.push(JSON.parse(options.body).record);
    return { status: 201, headers, json: async () => ({}) };
  }
  return { status: 200, headers, json: async () => ({ records: overloadRecords }) };
};
assert.deepEqual(await runWriteOverload('http://127.0.0.1', 'test', overloadFetch),
  { limit: 1, attempted: 8, accepted: 1, rejected: 7 });
await assert.rejects(() => runWriteOverload('http://127.0.0.1', 'test', async () => ({ status: 500, headers: new Headers(), json: async () => ({}) })));

const hostedRecords = [];
const hostedFetch = async (_url, options) => {
  if (options.method === 'POST') {
    const record = { ...JSON.parse(options.body).record, id: String(hostedRecords.length + 1) };
    hostedRecords.push(record);
    return { status: 201, json: async () => ({ record }) };
  }
  return { status: 200, json: async () => ({ records: [...hostedRecords] }) };
};
assert.equal((await runHostedWriteSmoke(hostedVqeOrigin, ['a', 'b'], hostedFetch, async () => {})).writesVerified, 4);
await assert.rejects(() => runHostedWriteSmoke('https://erp4-pesantren.tlusur.com', ['a', 'b'], hostedFetch));
await assert.rejects(() => runHostedWriteSmoke(hostedVqeOrigin, ['a'], hostedFetch));
console.log('VQE write-load safeguards and synthetic workload passed.');
