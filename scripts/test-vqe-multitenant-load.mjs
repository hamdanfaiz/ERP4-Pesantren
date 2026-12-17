import assert from 'node:assert/strict';
import { interleaveTokens, seedTenantStructures, verifyTenantStructures } from './load-test-vqe-multitenant.mjs';

const tenants = [{ tokens: ['a1', 'a2'] }, { tokens: ['b1', 'b2'] }];
assert.deepEqual(interleaveTokens(tenants), ['a1', 'b1', 'a2', 'b2']);
assert.throws(() => interleaveTokens([{ tokens: ['a'] }, { tokens: ['a'] }]));
const owners = new Map([['a1', 0], ['a2', 0], ['b1', 1], ['b2', 1]]);
const rows = [[], []];
let leak = false;
const fakeFetch = async (_url, options) => {
  const token = options.headers.Authorization.slice(7);
  const owner = owners.get(token);
  if (options.method === 'POST') {
    const record = { id: String(rows[owner].length + 1), name: JSON.parse(options.body).record.name };
    rows[owner].push(record);
    return { status: 201, json: async () => ({ record }) };
  }
  return { status: 200, json: async () => ({ records: leak ? rows.flat() : rows[owner] }) };
};
const records = await seedTenantStructures('http://127.0.0.1', tenants, fakeFetch);
assert.equal(records.length, 4);
assert.equal((await verifyTenantStructures('http://127.0.0.1', tenants, records, fakeFetch)).verifiedSessions, 4);
leak = true;
await assert.rejects(() => verifyTenantStructures('http://127.0.0.1', tenants, records, fakeFetch), /Isolasi/);
await assert.rejects(() => seedTenantStructures('http://127.0.0.1', tenants,
  async () => ({ status: 500, json: async () => ({}) })), /Penyimpanan/);
console.log('VQE multi-tenant load and isolation checks passed.');
