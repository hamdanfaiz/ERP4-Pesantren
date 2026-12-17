import assert from 'node:assert/strict';
import { createServer } from 'node:http';

// These routes only read data. PPDB search is a POST with no write operation.
function readChecks(date) {
  return [
    '/api/dashboard/snapshot', '/api/master-data/structures',
    '/api/master-data/references?domain=academic_subject', '/api/master-data/naming-series', '/api/users',
    '/api/tahfidz/snapshot', '/api/boarding/snapshot', '/api/boarding/permits',
    '/api/boarding/discipline', '/api/boarding/attendance?date=' + date,
    '/api/boarding/staff-assignments', '/api/boarding/facility-ops',
    '/api/academic/snapshot', '/api/cbt/admin/summary', '/api/lms/snapshot',
    '/api/healthcare/snapshot', '/api/ga/assets-snapshot', '/api/cooperative/snapshot',
    '/api/marketplace/snapshot', '/api/facility-bookings', '/api/donation/snapshot',
    '/api/library/snapshot', '/api/laundry/snapshot', '/api/finance/snapshot',
    '/api/erp/budget/snapshot', '/api/enterprise/units/snapshot',
    '/api/enterprise/finance/snapshot?view=transfers', '/api/communication/announcements',
    '/api/communication/ops', '/api/hris/snapshot',
    '/api/hris/shifts/snapshot?from=' + date + '&to=' + date,
    '/api/documents', '/api/system/settings', '/api/crm/contacts', '/api/alumni',
    '/api/alumni/events', '/api/alumni/tracer', '/api/ppdb/candidates/search',
  ];
}

function loopbackOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('API base must be an HTTP loopback origin.');
  }
  return url.origin;
}

async function runChecks(base, token, date) {
  const origin = loopbackOrigin(base);
  if (!token || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('A token and ISO date are required.');
  const paths = readChecks(date);
  const results = [];
  for (let i = 0; i < paths.length; i += 3) {
    const batch = await Promise.all(paths.slice(i, i + 3).map(async (path) => {
      try {
        const search = path === '/api/ppdb/candidates/search';
        const response = await fetch(origin + path, {
          method: search ? 'POST' : 'GET',
          headers: { Authorization: 'Bearer ' + token, ...(search ? { 'Content-Type': 'application/json' } : {}) },
          ...(search ? { body: JSON.stringify({ limit: 20 }) } : {}),
          redirect: 'error', signal: AbortSignal.timeout(30000),
        });
        const json = await response.json().then(() => true, () => false);
        return { path, status: response.status, json };
      } catch { return { path, status: 0, json: false }; }
    }));
    results.push(...batch);
  }
  return results;
}

async function selfTest() {
  assert.throws(() => loopbackOrigin('https://example.com/'));
  assert.throws(() => loopbackOrigin('http://localhost:3000/api'));
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    assert.equal(req.headers.authorization, 'Bearer synthetic-test');
    assert.equal(req.method, req.url === '/api/ppdb/candidates/search' ? 'POST' : 'GET');
    res.writeHead(req.url === '/api/users' ? 403 : 200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const results = await runChecks('http://127.0.0.1:' + server.address().port + '/', 'synthetic-test', '2026-12-15');
    assert.equal(requests, 38);
    assert.equal(results.filter((result) => result.status === 200 && result.json).length, 37);
    assert.equal(results.find((result) => result.path === '/api/users')?.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  console.log('Module read smoke self-test passed.');
}

if (process.argv.includes('--self-test')) {
  await selfTest();
} else {
  try {
    const results = await runChecks(process.env.ERP4_SMOKE_API_BASE || 'http://127.0.0.1:3002/',
      process.env.ERP4_SMOKE_ACCESS_TOKEN, process.env.ERP4_SMOKE_DATE || new Date().toISOString().slice(0, 10));
    const failed = results.filter((result) => result.status !== 200 || !result.json);
    console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed }, null, 2));
    if (failed.length) process.exitCode = 1;
  } catch {
    console.error('Module read smoke could not run. Check loopback origin, token and date.');
    process.exitCode = 1;
  }
}
