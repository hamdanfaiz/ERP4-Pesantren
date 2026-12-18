import assert from 'node:assert/strict';
import { ANNOUNCEMENT_PDF_LIMIT, parseAnnouncementPdf, readAnnouncementPdf, storeAnnouncementPdf } from '../src/server/communicationAttachment';

const bytes = Buffer.from('%PDF-1.7\nsynthetic\n%%EOF');
const input = { name: 'Pengumuman.pdf', base64: bytes.toString('base64') };
const parsed = parseAnnouncementPdf(input);
assert.equal(parsed.bytes.length, bytes.length);
assert.match(parsed.sha256, /^[0-9a-f]{64}$/);
for (const bad of [{ ...input, name: '../a.pdf' }, { ...input, name: 'a.exe' }, { ...input, base64: 'AAAA' },
  { ...input, base64: input.base64 + '!' }, { ...input, base64: Buffer.alloc(ANNOUNCEMENT_PDF_LIMIT + 1).toString('base64') }]) {
  assert.throws(() => parseAnnouncementPdf(bad));
}
const tenant = 'd2910000-0000-4000-8000-000000000001';
const request = 'd2910000-0000-4000-8000-000000000031';
const objects = new Map<string, Buffer>();
const storage = {
  async upload(path: string, body: Buffer) {
    if (objects.has(path)) return { error: { message: 'duplicate' } };
    objects.set(path, body); return { error: null };
  },
  async download(path: string) {
    const body = objects.get(path);
    return body ? { data: new Blob([new Uint8Array(body)]), error: null } : { data: null, error: {} };
  },
};
const client = { storage: { from: () => storage } } as any;
const saved = await storeAnnouncementPdf(client, tenant, request, input);
assert.deepEqual(await storeAnnouncementPdf(client, tenant, request, input), saved);
assert.deepEqual(await readAnnouncementPdf(client, tenant, saved.attachment_path, saved.attachment_sha256), bytes);
await assert.rejects(readAnnouncementPdf(client, request, saved.attachment_path, saved.attachment_sha256));
objects.set(saved.attachment_path, Buffer.from('%PDF-tampered'));
await assert.rejects(readAnnouncementPdf(client, tenant, saved.attachment_path, saved.attachment_sha256));

// Exercise the server authorization path with a mocked Supabase Data/Storage API.
process.env.SUPABASE_URL = 'https://test.invalid';
process.env.SUPABASE_SECRET_KEY = 'test-only';
const originalFetch = globalThis.fetch;
let status = 'sent';
let recipient = 'd2910000-0000-4000-8000-000000000011';
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  if (url.pathname === '/rest/v1/tenants') return json([{ id: tenant, status: 'active' }]);
  if (url.pathname === '/rest/v1/communication_announcements') {
    assert.equal(url.searchParams.get('tenant_id'), 'eq.' + tenant);
    return json([{ target_audience: 'Semua Wali Santri', status, attachment_path: saved.attachment_path,
      attachment_name: inputName, attachment_sha256: saved.attachment_sha256 }]);
  }
  if (url.pathname === '/rest/v1/rpc/communication_announcement_recipient_user_ids') return json([{ user_id: recipient }]);
  if (url.pathname.startsWith('/storage/v1/object/')) return new Response(bytes, { headers: { 'content-type': 'application/pdf' } });
  throw Error('Unexpected test request: ' + url.pathname);
}) as typeof fetch;
const inputName = input.name;
try {
  const { downloadCommunicationAttachment } = await import('../src/server/communicationAnnouncements');
  const wali = { uid: recipient, role: 'Walisantri', modulePermissions: {} } as any;
  const id = 'd2910000-0000-4000-8000-000000000021';
  assert.deepEqual((await downloadCommunicationAttachment(tenant, wali, id)).bytes, bytes);
  recipient = 'd2910000-0000-4000-8000-000000000012';
  await assert.rejects(downloadCommunicationAttachment(tenant, wali, id), (e: any) => e.status === 403);
  recipient = wali.uid; status = 'scheduled';
  await assert.rejects(downloadCommunicationAttachment(tenant, wali, id), (e: any) => e.status === 403);
  await assert.rejects(downloadCommunicationAttachment(tenant, { ...wali, modulePermissions: { 'communication.tab.announcements': false } }, id), (e: any) => e.status === 403);
} finally { globalThis.fetch = originalFetch; }
console.log('Lampiran pengumuman, validasi PDF, pengulangan, dan integritas lulus.');
