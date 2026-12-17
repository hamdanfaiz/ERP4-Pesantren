import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { fingerprintScope } from './build-source-fingerprint.mjs';

function serviceOrigin(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(label + ' harus berupa URL yang valid.'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))
    || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error(label + ' harus berupa origin HTTPS tanpa kredensial, path, atau parameter.');
  }
  return url.origin;
}

function isPrivilegedValue(value) {
  if (typeof value !== 'string') return false;
  if (value.startsWith('sb_secret_')) return true;
  const parts = value.split('.');
  if (parts.length !== 3 || !parts[0].startsWith('eyJ')) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return ['service_role', 'supabase_admin', 'postgres'].includes(payload.role);
  } catch { return false; }
}

export function validatePublicConfig(config, expectedSupabaseUrl) {
  const expected = serviceOrigin(expectedSupabaseUrl, 'Origin Supabase tujuan');
  if (!config || Array.isArray(config) || typeof config !== 'object') {
    throw new Error('Konfigurasi publik tidak valid.');
  }
  for (const [name, value] of Object.entries(config)) {
    if (!name.startsWith('VITE_') || typeof value !== 'string') {
      throw new Error('Konfigurasi publik memiliki format yang tidak diizinkan.');
    }
    if ((/SECRET|SERVICE_ROLE|PASSWORD|PRIVATE|TOKEN|ENCRYPTION|FINGERPRINT/i.test(name) && value)
      || isPrivilegedValue(value)) {
      throw new Error('Konfigurasi publik memuat nilai yang harus dirahasiakan.');
    }
  }
  if (serviceOrigin(config.VITE_SUPABASE_URL, 'Origin Supabase pada klien') !== expected) {
    throw new Error('Target Supabase pada klien berbeda dari tujuan yang diharapkan.');
  }
  const key = config.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || isPrivilegedValue(key)) throw new Error('Kunci publik Supabase belum valid.');
  return { publicConfigKeys: Object.keys(config).length };
}

function assertSourceSha256(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) {
    throw new Error('Sidik sumber harus berupa SHA-256 heksadesimal huruf kecil.');
  }
}

export function validateBuildInfo(info, expectedSourceSha256) {
  assertSourceSha256(expectedSourceSha256);
  if (info?.scope !== fingerprintScope || info?.sourceSha256 !== expectedSourceSha256) {
    throw new Error('Sidik build deployment berbeda dari sumber yang diharapkan.');
  }
}

export async function verifyDeployment({ baseUrl, expectedSupabaseUrl, expectedSourceSha256, fetchImpl = fetch }) {
  if (expectedSourceSha256 !== undefined) assertSourceSha256(expectedSourceSha256);
  const origin = serviceOrigin(baseUrl, 'Origin aplikasi');
  serviceOrigin(expectedSupabaseUrl, 'Origin Supabase tujuan');
  const read = async (path) => {
    let response;
    try {
      response = await fetchImpl(origin + path, {
        method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
      });
    } catch { throw new Error('Tidak dapat membaca ' + path + '.'); }
    if (!response.ok) throw new Error(path + ' mengembalikan HTTP ' + response.status + '.');
    try { return await response.json(); } catch { throw new Error(path + ' tidak mengembalikan JSON.'); }
  };
  const [live, ready, config] = await Promise.all([
    read('/health/live'), read('/health/ready'), read('/runtime-config.json'),
  ]);
  if (live?.status !== 'live') throw new Error('Pemeriksaan layanan belum lulus.');
  if (ready?.status !== 'ready') throw new Error('Pemeriksaan kesiapan backend belum lulus.');
  if (expectedSourceSha256 !== undefined) {
    validateBuildInfo(await read('/build-info.json'), expectedSourceSha256);
  }
  return { status: 'passed', ...validatePublicConfig(config, expectedSupabaseUrl) };
}

async function main() {
  const { values } = parseArgs({ options: {
    'base-url': { type: 'string' }, 'expected-supabase-url': { type: 'string' },
    'expected-source-sha256': { type: 'string' },
  } });
  if (!values['base-url'] || !values['expected-supabase-url']) {
    throw new Error('Gunakan --base-url dan --expected-supabase-url.');
  }
  const result = await verifyDeployment({
    baseUrl: values['base-url'], expectedSupabaseUrl: values['expected-supabase-url'],
    expectedSourceSha256: values['expected-source-sha256'],
  });
  console.log(JSON.stringify(result));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
