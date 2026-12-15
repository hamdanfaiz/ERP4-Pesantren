import assert from 'node:assert/strict';
import { assertBurstTarget, assertBurstBuild, runReadBursts, runReadOverload, burstLevels, wavesPerBurstLevel } from './load-test-vqe-read-bursts.mjs';

const env = { ERP4_SUPABASE_TEST_TARGET: 'staging', ERP4_ALLOW_STAGING_MUTATIONS: 'true',
  SUPABASE_PROJECT_REF: 'vqemuyzveuirlkvdggjd', SUPABASE_URL: 'https://vqemuyzveuirlkvdggjd.supabase.co' };
assert.doesNotThrow(() => assertBurstTarget(env));
for (const change of [
  { ERP4_SUPABASE_TEST_TARGET: 'production' }, { ERP4_ALLOW_STAGING_MUTATIONS: 'false' },
  { SUPABASE_PROJECT_REF: 'ptsasgdvgrbdtgyqieie' },
  { SUPABASE_URL: 'https://ptsasgdvgrbdtgyqieie.supabase.co' },
  { SUPABASE_URL: 'https://vqemuyzveuirlkvdggjd.supabase.co.evil.test' },
  { SUPABASE_URL: 'https://vqemuyzveuirlkvdggjd.supabase.co/rest' },
]) assert.throws(() => assertBurstTarget({ ...env, ...change }));
assert.throws(() => assertBurstTarget(env, ['--target', 'production']));
assert.doesNotThrow(() => assertBurstBuild({ scope: 'erp4-runtime-v2', sourceSha256: 'abc' }, 'abc'));
assert.throws(() => assertBurstBuild({ scope: 'erp4-runtime-v2', sourceSha256: 'old' }, 'abc'));
const tokens = Array.from({ length: 10 }, (_, i) => 'synthetic-' + i);
let active = 0, peak = 0;
const success = async () => {
  active++; peak = Math.max(peak, active);
  await new Promise(resolve => setTimeout(resolve, 1));
  active--;
  return { status: 200, headers: new Headers(), json: async () => ({}) };
};
const levels = await runReadBursts('http://127.0.0.1', tokens, success);
assert.deepEqual(levels.map(x => x.concurrentAccounts), burstLevels);
assert.equal(levels.at(-1).requests, 10 * wavesPerBurstLevel);
assert.equal(peak, 10);
await assert.rejects(() => runReadBursts('http://127.0.0.1', tokens.slice(1), success));
await assert.rejects(() => runReadBursts('http://127.0.0.1', tokens, async () => { throw Error('offline'); }));
let calls = 0;
const busy = async () => {
  const n = calls++;
  return n > 0 && n < 10
    ? { status: 503, headers: new Headers({ 'retry-after': '1' }), json: async () => ({ code: 'SERVER_BUSY' }) }
    : { status: 200, headers: new Headers(), json: async () => ({}) };
};
assert.deepEqual(await runReadOverload('http://127.0.0.1', tokens, busy),
  { limit: 1, attempted: 10, accepted: 1, rejected: 9, recoveryStatus: 200 });
await assert.rejects(() => runReadOverload('http://127.0.0.1', tokens, success));
console.log('VQE distinct-session read burst safeguards passed.');
