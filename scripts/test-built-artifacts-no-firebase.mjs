import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const bundlePattern = /\.(?:m?js|cjs)$/i;
const firebaseSdkPattern = /(?:^|[^A-Za-z0-9_-])(?:firebase(?:-admin)?|@firebase)\/(?:app|auth|firestore|storage|database)(?=$|[^A-Za-z0-9_-])/i;
const firebaseEndpointPattern = /\b(?:firestore\.googleapis\.com|firebasestorage\.googleapis\.com|firebasedatabase\.app|firebaseio\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseapp\.com)\b/i;

assert.ok(fs.existsSync(dist), 'Build output dist/ must exist before checking runtime bundles.');

function listBundles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listBundles(absolutePath);
    return bundlePattern.test(entry.name) ? [absolutePath] : [];
  });
}

const bundles = listBundles(dist);
assert.ok(bundles.length > 0, 'No compiled JavaScript bundles were found under dist/.');

const violations = [];
for (const bundlePath of bundles) {
  const bundle = fs.readFileSync(bundlePath, 'utf8');
  const relativePath = path.relative(root, bundlePath).replaceAll('\\', '/');
  for (const [label, pattern] of [['Firebase SDK package', firebaseSdkPattern], ['Firebase service endpoint', firebaseEndpointPattern]]) {
    const match = pattern.exec(bundle);
    if (match) violations.push(`${relativePath} contains ${label} ${match[0]}`);
  }
}

assert.deepEqual(violations, [], `Compiled application artifacts must not contain Firebase SDKs or service endpoints:\n${violations.join('\n')}`);
console.log(`Compiled runtime guard passed (${bundles.length} JavaScript artifacts contain no Firebase SDK package references or service endpoints). Legacy record-source labels are not service connections.`);
