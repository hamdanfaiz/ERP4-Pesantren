import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const fingerprintScope = 'erp4-runtime-v2';
const textExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json', '.sql', '.html', '.svg', '.lock']);
const assetExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.pdf']);
const required = ['server.ts', 'vite.config.ts', 'tsconfig.json', 'index.html', 'package.json', 'scripts/build-source-fingerprint.mjs', 'scripts/start-production.mjs'];

export function computeSourceFingerprint(root, kind = 'source') {
  const files = [...required];
  for (const name of ['package-lock.json', 'bun.lock']) {
    if (existsSync(path.join(root, name))) files.push(name);
  }
  function collect(relative) {
    const absolute = path.join(root, relative);
    if (!existsSync(absolute)) return;
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const name = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) collect(name);
      else if (entry.isFile()) {
        const extension = path.extname(entry.name).toLowerCase();
        if (textExtensions.has(extension) || assetExtensions.has(extension)) files.push(name);
      }
    }
  }
  for (const directory of ['src', 'public', 'supabase/migrations']) collect(directory);
  files.sort();
  const digest = createHash('sha256');
  for (const name of files) {
    const category = ['package-lock.json', 'bun.lock'].includes(name) ? 'locks'
      : name.startsWith('supabase/migrations/') ? 'migrations'
      : (name.startsWith('src/') || name.startsWith('public/')) ? 'application' : 'configuration';
    if (kind === 'source' ? category === 'locks' : category !== kind) continue;
    const content = readFileSync(path.join(root, name));
    const normalized = textExtensions.has(path.extname(name).toLowerCase())
      ? Buffer.from(content.toString('utf8').replaceAll('\r\n', '\n')) : content;
    digest.update(name + '\0');
    digest.update(createHash('sha256').update(normalized).digest());
  }
  return digest.digest('hex');
}

export function computeSourceParts(root) {
  return Object.fromEntries(['application', 'migrations', 'configuration', 'locks']
    .map((kind) => [kind, computeSourceFingerprint(root, kind)]));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const sourceSha256 = computeSourceFingerprint(root);
  if (process.argv[2] === '--check') {
    const info = JSON.parse(readFileSync(path.join(root, 'dist', 'build-info.json'), 'utf8'));
    if (info.scope !== fingerprintScope || info.sourceSha256 !== sourceSha256) {
      throw new Error('Sidik build berbeda dari sumber checkout.');
    }
    console.log('Sidik build cocok dengan sumber checkout.');
  } else if (process.argv[2] === '--parts') {
    console.log(JSON.stringify(computeSourceParts(root)));
  } else if (process.argv.length === 2) {
    console.log(sourceSha256);
  } else {
    throw new Error('Gunakan tanpa argumen atau --check.');
  }
}
