import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Each script creates isolated synthetic fixtures and enforces its own target guard.
export const vqeSuite = Object.freeze([
  'master-data-user-access', 'academic-alumni-communication', 'boarding',
  'cbt', 'education-health-boarding', 'finance', 'healthcare',
  'hris-boarding-workflows', 'intelligence-rbac', 'inventory-marketplace',
  'library-finance', 'lms', 'operational-role', 'unit-budget-assets-crm',
].map(name => ({ name, file: `test-${name}-uat-http.mjs` })).concat([
  { name: 'tahfidz', file: 'test-tahfidz-runtime-http.mjs' },
  { name: 'document-center', file: 'test-document-center-http.mjs' },
  { name: 'finance-storage', file: 'test-finance-storage-http.mjs' },
  { name: 'library-storage', file: 'test-library-storage-http.mjs' },
  { name: 'rbac-browser', file: 'test-rbac-browser-uat.mjs' },
]));

export function selectSuite(names = []) {
  const requested = new Set(names);
  for (const name of requested) {
    if (!vqeSuite.some(test => test.name === name)) throw new Error(`Uji tidak dikenal: ${name}`);
  }
  return requested.size ? vqeSuite.filter(test => requested.has(test.name)) : [...vqeSuite];
}

export async function runSuite(tests, execute, report = () => {}) {
  const results = [];
  for (const test of tests) {
    const start = Date.now();
    const code = await execute(test);
    const result = { name: test.name, passed: code === 0, seconds: Math.round((Date.now() - start) / 1000) };
    results.push(result);
    report(result);
    // A failure can leave fixtures requiring investigation. Stop before creating more.
    if (!result.passed) break;
  }
  return results;
}

function executeTest(test) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(root, 'scripts', test.file)], {
      cwd: root, env: process.env, stdio: 'ignore', windowsHide: true,
    });
    child.once('error', () => resolve(1));
    child.once('exit', code => resolve(code ?? 1));
  });
}

async function main() {
  const { values } = parseArgs({ options: {
    list: { type: 'boolean' }, only: { type: 'string', multiple: true },
  } });
  const tests = selectSuite(values.only);
  if (values.list) {
    for (const test of tests) console.log(`${test.name} ${test.file}`);
    return;
  }
  if (process.env.ERP4_SUPABASE_TEST_TARGET !== 'staging') {
    throw new Error('Runner memerlukan ERP4_SUPABASE_TEST_TARGET=staging.');
  }
  const { getSupabaseTestEnvironment } = await import('./supabase-test-environment.mjs');
  getSupabaseTestEnvironment({ allowStagingWrites: true });
  const results = await runSuite(tests, executeTest, result => {
    console.log(`${result.name} ${result.passed ? 'LULUS' : 'GAGAL'} (${result.seconds} dtk)`);
  });
  console.log(`${results.filter(result => result.passed).length}/${tests.length} uji lulus.`);
  if (results.some(result => !result.passed)) {
    throw new Error('Suite dihentikan. Periksa isolasi fixture dan jalankan uji yang gagal secara terpisah.');
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
