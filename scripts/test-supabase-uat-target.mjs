import assert from 'node:assert/strict';
import { assertSyntheticUatTarget } from './supabase-test-environment.mjs';

const ci = { GITHUB_ACTIONS: 'true', RUNNER_OS: 'Linux', ERP4_SUPABASE_TEST_TARGET: 'local' };
const staging = { ERP4_ALLOW_STAGING_MUTATIONS: 'true' };
assert.doesNotThrow(() => assertSyntheticUatTarget('local', 'http://127.0.0.1:54321', ci));
assert.doesNotThrow(() => assertSyntheticUatTarget('staging', 'https://vqemuyzveuirlkvdggjd.supabase.co', staging));
for (const [target, url, env] of [
  ['local', 'http://127.0.0.1:54321', {}],
  ['local', 'https://ptsasgdvgrbdtgyqieie.supabase.co', ci],
  ['staging', 'https://ptsasgdvgrbdtgyqieie.supabase.co', staging],
  ['staging', 'https://vqemuyzveuirlkvdggjd.supabase.co', {}],
  ['staging', 'http://vqemuyzveuirlkvdggjd.supabase.co', staging],
  ['production', 'https://ptsasgdvgrbdtgyqieie.supabase.co', ci],
  ['local', 'invalid', ci],
]) assert.throws(() => assertSyntheticUatTarget(target, url, env));
console.log('Synthetic UAT target restrictions passed.');
