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
console.log('Lampiran pengumuman, validasi PDF, pengulangan, dan integritas lulus.');
